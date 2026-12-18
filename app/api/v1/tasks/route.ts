import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse, PaginatedResponse } from "@/lib/types/api";
import { Task, TaskModule, TaskStatus } from "@/lib/types/task";
import { getDbReady } from "@/lib/db/client";
import { tasks, properties, users, payments, taskMilestones } from "@/db/schema";
import { eq, and, sql, desc, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  calculateTaskPricing,
  resolveTaskDualPricing,
  formatOperativeCode,
} from "@/lib/services/pricing";
import { resolveTaskExecutionBlueprint } from "@/lib/services/taskBlueprints";
import {
  getPlatformPricingConfig,
  computeDerivedPricing,
} from "@/lib/services/pricingConfigService";
import {
  getOrCreateCreditWallet,
  spendCredits,
} from "@/lib/services/creditLedgerService";
import { notifyAdmins } from "@/lib/services/notificationService";

const clientUserAlias = alias(users, "client_user");

export const GET = withAuth(async (req: NextRequest, { user }) => {
  try {
    const db = await getDbReady();
    const searchParams = req.nextUrl.searchParams;
    const moduleType = searchParams.get("module") as TaskModule | null;
    const status = searchParams.get("status");
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "20", 10);

    const conditions = [];

    if (user.role === "USER") {
      conditions.push(eq(tasks.userId, user.sub));
    } else if (user.role === "AGENT") {
      const isQueueQuery =
        searchParams.get("queue") === "true" ||
        (status && status.includes("PENDING") && status.includes("MATCHED"));
      if (isQueueQuery) {
        // Return both:
        // 1) Tasks directly assigned to this agent awaiting acceptance (status = MATCHED)
        // 2) Unassigned tasks in the public pool (agentId IS NULL and status = PENDING)
        conditions.push(
          sql`((${tasks.agentId} = ${user.sub} AND ${tasks.status} = 'MATCHED') OR (${tasks.agentId} IS NULL AND ${tasks.status} = 'PENDING'))`
        );
      } else if (status === "open" || status === "PENDING") {
        // Unassigned open tasks available for agents to apply for
        conditions.push(
          sql`${tasks.agentId} IS NULL AND ${tasks.status} = 'PENDING'`
        );
      } else {
        // Default: tasks assigned to this agent
        conditions.push(eq(tasks.agentId, user.sub));
      }
    }

    const propertyId = searchParams.get("propertyId");

    if (moduleType) {
      conditions.push(eq(tasks.moduleType, moduleType));
    }

    if (propertyId) {
      conditions.push(eq(tasks.propertyId, propertyId));
    }

    if (status && status !== "open") {
      const statuses = status
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean) as TaskStatus[];
      if (statuses.length === 1) {
        conditions.push(eq(tasks.status, statuses[0]));
      } else if (statuses.length > 1) {
        conditions.push(inArray(tasks.status, statuses));
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const dbTasks = await db
      .select({
        task: tasks,
        agentName: users.name,
        clientName: clientUserAlias.name,
        clientEmail: clientUserAlias.email,
      })
      .from(tasks)
      .leftJoin(users, eq(tasks.agentId, users.id))
      .leftJoin(clientUserAlias, eq(tasks.userId, clientUserAlias.id))
      .where(whereClause)
      .orderBy(desc(tasks.createdAt))
      .limit(limit)
      .offset((page - 1) * limit);

    // Reconcile any DRAFT tasks that have a completed Paystack payment
    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    for (const row of dbTasks) {
      const t = row.task;
      if (t.status === "DRAFT") {
        const taskPayments = await db
          .select()
          .from(payments)
          .where(eq(payments.taskId, t.id))
          .orderBy(desc(payments.createdAt))
          .limit(2);

        const captured = taskPayments.find((p) => p.status === "CAPTURED");
        if (captured) {
          await db
            .update(tasks)
            .set({ status: "PENDING", updatedAt: new Date() })
            .where(eq(tasks.id, t.id));
          t.status = "PENDING";
        } else if (secretKey) {
          const pendingWithRef = taskPayments.find(
            (p) => p.status === "PENDING" && p.gatewayRef
          );
          if (pendingWithRef?.gatewayRef) {
            try {
              const verifyRes = await fetch(
                `https://api.paystack.co/transaction/verify/${encodeURIComponent(
                  pendingWithRef.gatewayRef
                )}`,
                {
                  headers: { Authorization: `Bearer ${secretKey}` },
                }
              );
              const verifyJson = await verifyRes.json();
              if (
                verifyRes.ok &&
                verifyJson.status &&
                verifyJson.data?.status === "success"
              ) {
                await Promise.all([
                  db
                    .update(payments)
                    .set({ status: "CAPTURED" })
                    .where(eq(payments.id, pendingWithRef.id)),
                  db
                    .update(tasks)
                    .set({ status: "PENDING", updatedAt: new Date() })
                    .where(eq(tasks.id, t.id)),
                ]);
                t.status = "PENDING";
              }
            } catch {
              // Non-blocking fallback
            }
          }
        }
      }
    }

    const isAdmin = ["ADMIN", "SUPER_ADMIN"].includes(user.role);
    const isAgent = user.role === "AGENT";

    const mappedTasks: Task[] = dbTasks.map(({ task: t, agentName, clientName, clientEmail }) => {
      const dual = resolveTaskDualPricing(t);
      const operativeCode = t.agentId ? formatOperativeCode(t.agentId) : null;
      const executionBlueprint = resolveTaskExecutionBlueprint({
        moduleType: t.moduleType,
        description: t.description,
        formData: (t.formData as Record<string, any>) ?? null,
      });
      const normalizedAgentTargetHours =
        t.moduleType === "PROPERTY_OVERSITE" && (!t.agentTargetHours || t.agentTargetHours <= 24)
          ? 72
          : t.agentTargetHours || 24;

      // Role-specific price & identity exposure:
      // - AGENT only ever sees `agentPayoutNgn` as `priceNgn`
      // - USER only ever sees `clientPriceNgn` and anonymized `OS-XXXXXX` code (never agent real name)
      // - ADMIN sees both `clientPriceNgn`, `agentPayoutNgn`, `platformMarginNgn`, real agent name, and `OS-XXXXXX`
      const visiblePriceNgn = isAgent ? dual.agentPayoutNgn : dual.clientPriceNgn;
      const visibleAgentName = isAdmin
        ? agentName || null
        : operativeCode
          ? `Operative ${operativeCode}`
          : null;

      return {
        ...t,
        moduleType: t.moduleType as TaskModule,
        status: t.status as TaskStatus,
        priority: t.priority ?? "normal",
        agentTargetHours: normalizedAgentTargetHours,
        executionBlueprint,
        formData: (t.formData as Record<string, unknown>) ?? null,
        pricingBreakdown: (t.pricingBreakdown as Record<string, any>) ?? null,
        locationLat: t.locationLat ? parseFloat(t.locationLat) : undefined,
        locationLng: t.locationLng ? parseFloat(t.locationLng) : undefined,
        priceNgn: visiblePriceNgn,
        clientPriceNgn: isAdmin ? dual.clientPriceNgn : undefined,
        agentPayoutNgn: isAdmin || isAgent ? dual.agentPayoutNgn : undefined,
        platformMarginNgn: isAdmin ? dual.platformMarginNgn : undefined,
        isAgentPayExplicitlySet: isAdmin ? dual.isAgentPayExplicitlySet : undefined,
        clientPromisedDeliveryDate: t.clientPromisedDeliveryDate
          ? t.clientPromisedDeliveryDate.toISOString()
          : null,
        scheduledAt: t.scheduledAt ? t.scheduledAt.toISOString() : null,
        completedAt: t.completedAt ? t.completedAt.toISOString() : null,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt ? t.updatedAt.toISOString() : undefined,
        agentName: visibleAgentName,
        agentCode: operativeCode,
        clientName: isAdmin
          ? clientName || clientEmail?.split("@")[0] || "Client"
          : undefined,
        assignee: t.agentId
          ? {
              id: t.agentId,
              name: visibleAgentName || operativeCode || "Operative",
              badge: operativeCode || undefined,
            }
          : null,
        property: t.locationAddress
          ? {
              id: t.propertyId || undefined,
              address: t.locationAddress,
            }
          : null,
      };
    });

    return NextResponse.json<PaginatedResponse<Task>>({
      success: true,
      data: mappedTasks,
      pagination: {
        page,
        limit,
        total: mappedTasks.length,
        totalPages: 1,
      },
    });
  } catch (error) {
    console.error("GET /tasks error:", error);
    return NextResponse.json(
      {
        success: false,
        error: { code: "INTERNAL_ERROR", message: (error as Error).message },
      },
      { status: 500 }
    );
  }
});

export const POST = withAuth(async (req: NextRequest, { user }) => {
  try {
    const db = await getDbReady();
    const body = await req.json();
    const {
      moduleType,
      title,
      description,
      locationAddress,
      locationLat,
      locationLng,
      propertyId,
      waypoints = [],
      purchaseItems = [],
      requiresOfficialDocs = false,
      isExpress = false,
      perimeterScale = "standard",
      requestedHours,
      requestedTurnaroundHours,
      requestedDeliveryDate,
      milestones: bodyMilestones,
      formData,
    } = body;
    if (!moduleType || !title) {
      return NextResponse.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Module type and title are required" },
        },
        { status: 400 }
      );
    }

    let finalAddress = locationAddress;
    let finalLat = locationLat;
    let finalLng = locationLng;

    // Automatically inherit location from property if not provided
    if (propertyId && !finalAddress) {
      const linkedProps = await db
        .select()
        .from(properties)
        .where(eq(properties.id, propertyId))
        .limit(1);
      if (linkedProps.length > 0) {
        finalAddress = linkedProps[0].address;
        finalLat = linkedProps[0].latitude;
        finalLng = linkedProps[0].longitude;
      }
    }

    // Verify user exists and is active in database
    const [existingUser] = await db
      .select({ id: users.id, isActive: users.isActive })
      .from(users)
      .where(eq(users.id, user.sub))
      .limit(1);

    if (!existingUser) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "UNAUTHORIZED",
            message:
              "User account associated with this session no longer exists in database. Please re-authenticate.",
          },
        },
        { status: 401 }
      );
    }

    if (!existingUser.isActive) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "FORBIDDEN",
            message: "This account has been deactivated. Please contact support.",
          },
        },
        { status: 403 }
      );
    }

    // Compute effective requested hours from explicit hours or target delivery date
    const now = new Date();
    let effectiveRequestedHours: number | undefined =
      typeof requestedHours === "number" && Number.isFinite(requestedHours) && requestedHours >= 6
        ? requestedHours
        : typeof requestedTurnaroundHours === "number" &&
            Number.isFinite(requestedTurnaroundHours) &&
            requestedTurnaroundHours >= 6
          ? requestedTurnaroundHours
          : undefined;

    let explicitDeliveryDate: Date | null = null;
    if (requestedDeliveryDate && typeof requestedDeliveryDate === "string") {
      const parsed = new Date(requestedDeliveryDate);
      if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > now.getTime()) {
        explicitDeliveryDate = parsed;
        const diffHours = Math.max(
          6,
          Math.round((parsed.getTime() - now.getTime()) / (60 * 60 * 1000))
        );
        if (!effectiveRequestedHours) {
          effectiveRequestedHours = diffHours;
        }
      }
    }

    // Automatically compute SLA parameters & live V3 parametric credit requirement
    const quote = calculateTaskPricing({
      moduleType,
      waypoints,
      purchaseItems,
      requiresOfficialDocs,
      isExpress,
      perimeterScale,
      requestedHours: effectiveRequestedHours,
    });

    const pricingConfig = await getPlatformPricingConfig();
    const derivedPricing = computeDerivedPricing(pricingConfig);
    const matchedModule = derivedPricing.modules.find((m) => m.moduleType === moduleType);
    const creditsRequired =
      matchedModule?.clientCredits ??
      Math.max(1, Math.round(quote.totalNgn / Math.max(1, pricingConfig.creditValueNgn)));
    const impliedNgn = creditsRequired * pricingConfig.creditValueNgn;

    // Enforce upfront credit reservation for client submissions (Admins bypass for manual seeding)
    const shouldChargeCredits = user.role === "USER" && creditsRequired > 0;
    if (shouldChargeCredits) {
      const wallet = await getOrCreateCreditWallet(user.sub);
      const totalAvailable =
        Number(wallet.monthlyCreditsRemaining || 0) +
        Number(wallet.topUpCreditsBalance || 0);
      if (totalAvailable < creditsRequired) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "INSUFFICIENT_CREDITS",
              message: `Insufficient credits: this request requires ${creditsRequired} credits, but your balance is ${totalAvailable} credits. Please purchase a Credit Pack or upgrade your plan.`,
            },
            data: {
              creditsRequired,
              creditsAvailable: totalAvailable,
            },
          },
          { status: 402 }
        );
      }
    }

    const promisedDeliveryDate =
      explicitDeliveryDate ??
      new Date(now.getTime() + quote.clientPromisedHours * 60 * 60 * 1000);

    const enrichedFormData = {
      ...(formData && typeof formData === "object" ? (formData as Record<string, any>) : {}),
      creditsRequired,
      creditsSpent: shouldChargeCredits ? creditsRequired : 0,
    };

    const [newTask] = await db
      .insert(tasks)
      .values({
        userId: user.sub,
        moduleType,
        status: "PENDING",
        priority: isExpress ? "urgent" : "normal",
        title,
        description,
        locationAddress: finalAddress,
        locationLat: finalLat ? String(finalLat) : null,
        locationLng: finalLng ? String(finalLng) : null,
        propertyId,
        pricingMode: quote.pricingMode,
        quoteStatus: quote.requiresAdminQuote ? "PENDING_ADMIN_PRICE" : "ESTIMATED",
        agentTargetHours: quote.agentTargetHours,
        clientPromisedHours: quote.clientPromisedHours,
        clientPromisedDeliveryDate: promisedDeliveryDate,
        waypoints: waypoints.length > 0 ? waypoints : null,
        purchaseItems: purchaseItems.length > 0 ? purchaseItems : null,
        requiresOfficialDocs,
        pricingBreakdown: quote,
        formData: enrichedFormData,
        priceNgn: String(impliedNgn),
      })
      .returning();

    if (shouldChargeCredits) {
      await spendCredits({
        userId: user.sub,
        amount: creditsRequired,
        taskId: newTask.id,
        note: `Reserved ${creditsRequired} credits for "${newTask.title}" (${moduleType}).`,
      });
    }

    // Persist any user-entered milestones directly into task_milestones (never seed mock milestones)
    const rawUserMilestones: any[] = Array.isArray(bodyMilestones) && bodyMilestones.length > 0
      ? bodyMilestones
      : Array.isArray((formData as Record<string, any>)?.milestones)
        ? ((formData as Record<string, any>).milestones as any[])
        : [];

    if (rawUserMilestones.length > 0) {
      const parseMilestoneDate = (val: unknown): Date | null => {
        if (!val || typeof val !== "string") return null;
        const trimmed = val.trim();
        if (!trimmed || trimmed === "DD/MM/YYYY" || trimmed === "TBD") return null;
        const ddmmyyyy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (ddmmyyyy) {
          const d = new Date(Number(ddmmyyyy[3]), Number(ddmmyyyy[2]) - 1, Number(ddmmyyyy[1]));
          return Number.isNaN(d.getTime()) ? null : d;
        }
        const parsed = new Date(trimmed);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
      };

      const milestoneRows = rawUserMilestones
        .map((m: any, idx: number) => {
          const mTitle =
            typeof m === "string"
              ? m.trim()
              : String(m?.title || m?.name || "").trim();
          if (!mTitle) return null;
          const mDesc =
            typeof m === "object" && m
              ? String(m.description || (m.date ? `Target date: ${m.date}` : "")).trim()
              : "";
          return {
            taskId: newTask.id,
            title: mTitle,
            description: mDesc || null,
            orderIndex: idx + 1,
            deliverableType: "INSPECTION_CHECKLIST",
            targetDate: typeof m === "object" && m ? parseMilestoneDate(m.targetDate || m.date) : null,
            status: "PENDING" as const,
            completionPct: 0,
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      if (milestoneRows.length > 0) {
        await db.insert(taskMilestones).values(milestoneRows);
      }
    }

    // Notify Admins that a new task has been submitted for triage / scope review / dispatch
    try {
      await notifyAdmins({
        type: "TASK_UPDATE",
        title: `New Task for Admin Review: ${newTask.title}`,
        body: `A client submitted "${newTask.title}" (${String(moduleType).replace(/_/g, " ")} · ${creditsRequired} Credits reserved). Review scope, edit milestones if needed, or assign an operative.`,
        taskId: newTask.id,
        actionPath: `/admin/tasks/${newTask.id}`,
        ctaLabel: "Review Task",
      });
    } catch {
      // Non-blocking notification failure
    }

    const createdTask: Task = {
      ...newTask,
      moduleType: newTask.moduleType as TaskModule,
      status: newTask.status as TaskStatus,
      priority: newTask.priority ?? "normal",
      formData: (newTask.formData as Record<string, unknown>) ?? null,
      locationLat: newTask.locationLat ? parseFloat(newTask.locationLat) : undefined,
      locationLng: newTask.locationLng ? parseFloat(newTask.locationLng) : undefined,
      priceNgn: newTask.priceNgn ? parseFloat(newTask.priceNgn) : undefined,
      scheduledAt: newTask.scheduledAt ? newTask.scheduledAt.toISOString() : null,
      completedAt: newTask.completedAt ? newTask.completedAt.toISOString() : null,
      createdAt: newTask.createdAt.toISOString(),
      updatedAt: newTask.updatedAt ? newTask.updatedAt.toISOString() : undefined,
    };

    return NextResponse.json<ApiResponse<Task>>(
      {
        success: true,
        data: createdTask,
      },
      { status: 201 }
    );
  } catch (error: any) {
    const fullErrorStr = `${error?.message || ""} ${error?.cause?.message || ""} ${error?.cause?.detail || ""}`;
    const errCode = error?.code || error?.cause?.code;

    if (
      errCode === "23503" ||
      fullErrorStr.includes("foreign key constraint") ||
      fullErrorStr.includes("tasks_user_id_users_id_fk")
    ) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "UNAUTHORIZED",
            message:
              "User account associated with this session no longer exists in database. Please re-authenticate.",
          },
        },
        { status: 401 }
      );
    }
    return NextResponse.json(
      {
        success: false,
        error: { code: "INTERNAL_ERROR", message: error?.message || String(error) },
      },
      { status: 500 }
    );
  }
});
