import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse } from "@/lib/types/api";
import { Task, TaskModule, TaskStatus } from "@/lib/types/task";
import { getDbReady } from "@/lib/db/client";
import { tasks, users, taskMilestones, taskReports, properties, payments, taskChats, notifications, legalConsultations, dueDiligenceDossiers } from "@/db/schema";
import { eq, asc, desc } from "drizzle-orm";
import { extractMilestoneMeta } from "@/app/api/v1/tasks/[id]/milestones/route";
import { resolveTaskDualPricing, formatOperativeCode } from "@/lib/services/pricing";
import { extractAdminPolicy } from "@/lib/auth/adminPermissions";
import { resolveTaskExecutionBlueprint } from "@/lib/services/taskBlueprints";
import { notifyUser } from "@/lib/services/notificationService";

// Parse DD/MM/YYYY or ISO date string into Date | null
function parseFlexibleDate(val: unknown): Date | null {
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
}

export const GET = withAuth<{ id: string }>(
  async (req: NextRequest, { user, params }) => {
    try {
      const { id } = await params;
      const db = await getDbReady();

      const dbTasks = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);

      if (dbTasks.length === 0) {
        return NextResponse.json(
          { success: false, error: { code: "NOT_FOUND", message: "Task not found" } },
          { status: 404 }
        );
      }

      const t = dbTasks[0];
      const isAdmin = ["ADMIN", "SUPER_ADMIN"].includes(user.role);
      const isAgent = user.role === "AGENT";

      // Enforce ownership/assignment authorization (agents may preview unassigned PENDING tasks)
      const canViewTask =
        isAdmin ||
        t.userId === user.sub ||
        t.agentId === user.sub ||
        (isAgent && !t.agentId && t.status === "PENDING");

      if (!canViewTask) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "FORBIDDEN",
              message: "You do not have permission to view this task.",
            },
          },
          { status: 403 }
        );
      }

      // 0. Reconcile payment status if task is still in DRAFT or UNDER_REVIEW
      if (t.status === "DRAFT" || t.status === "UNDER_REVIEW") {
        const taskPayments = await db
          .select()
          .from(payments)
          .where(eq(payments.taskId, t.id))
          .orderBy(desc(payments.createdAt))
          .limit(3);

        const capturedPayment = taskPayments.find((p) => p.status === "CAPTURED");
        if (capturedPayment) {
          await db
            .update(tasks)
            .set({ status: "PENDING", updatedAt: new Date() })
            .where(eq(tasks.id, t.id));
          t.status = "PENDING";
        } else {
          const secretKey = process.env.PAYSTACK_SECRET_KEY;
          const pendingWithRef = taskPayments.find(
            (p) => p.status === "PENDING" && p.gatewayRef
          );
          if (secretKey && pendingWithRef?.gatewayRef) {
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

      // 1. Fetch Assigned Agent Info
      let agentData: {
        id: string;
        name: string;
        realName?: string | null;
        title: string;
        badge: string;
        avatarUrl?: string | null;
        phone?: string | null;
        email?: string | null;
      } | null = null;

      if (t.agentId) {
        const [agentUser] = await db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            title: users.title,
            avatarUrl: users.avatarUrl,
            phone: users.phone,
          })
          .from(users)
          .where(eq(users.id, t.agentId))
          .limit(1);

        if (agentUser) {
          const badge = formatOperativeCode(agentUser.id);
          // End User ONLY ever sees the anonymized OS-XXXXXX operative badge (never real name or phone)
          agentData = {
            id: agentUser.id,
            name: isAdmin ? agentUser.name || badge : `Operative ${badge}`,
            realName: isAdmin ? agentUser.name : undefined,
            title: agentUser.title || "Oversite Field Operative",
            badge,
            avatarUrl: isAdmin ? agentUser.avatarUrl : null,
            phone: isAdmin ? agentUser.phone : null,
            email: isAdmin ? agentUser.email : null,
          };
        }
      }

      // 2. Resolve Task Execution Blueprint & Fetch Milestones
      // NEVER auto-seed mock/hardcoded milestones. Only hydrate user-entered milestones from formData if not yet persisted.
      const executionBlueprint = resolveTaskExecutionBlueprint({
        moduleType: t.moduleType,
        description: t.description,
        formData: (t.formData as Record<string, any>) ?? null,
      });

      let milestones = await db
        .select()
        .from(taskMilestones)
        .where(eq(taskMilestones.taskId, id))
        .orderBy(asc(taskMilestones.orderIndex));

      const fdMilestones = Array.isArray((t.formData as Record<string, any>)?.milestones)
        ? ((t.formData as Record<string, any>).milestones as any[])
        : [];

      if (milestones.length === 0 && fdMilestones.length > 0) {
        const userEnteredRows = fdMilestones
          .map((m: any, idx: number) => {
            const rawTitle =
              typeof m === "string"
                ? m.trim()
                : String(m?.title || m?.name || "").trim();
            if (!rawTitle) return null;
            const rawDesc =
              typeof m === "object" && m
                ? String(m.description || (m.date ? `Target date: ${m.date}` : "")).trim()
                : "";
            const parsedDate =
              typeof m === "object" && m
                ? parseFlexibleDate(m.targetDate || m.date)
                : null;
            return {
              taskId: t.id,
              title: rawTitle,
              description: rawDesc || null,
              orderIndex: idx + 1,
              deliverableType: "INSPECTION_CHECKLIST",
              targetDate: parsedDate,
              status: "PENDING" as const,
              completionPct: 0,
            };
          })
          .filter((row): row is NonNullable<typeof row> => row !== null);

        if (userEnteredRows.length > 0) {
          try {
            milestones = await db
              .insert(taskMilestones)
              .values(userEnteredRows)
              .returning();
          } catch (hydrateErr) {
            console.warn("Could not hydrate user-entered milestones:", hydrateErr);
          }
        }
      }

      const enrichedMilestones = milestones.map((m) => {
        const meta = extractMilestoneMeta(m.checklist);
        return {
          ...m,
          mediaUrls: meta.mediaUrls,
          structuredData: meta.structuredData,
          agentNote: meta.agentNote,
          pendingApproval: meta.pendingApproval,
          pdfGenerated: meta.pdfGenerated,
        };
      });

      // 3. Fetch Task Report
      const [dbReport] = await db
        .select()
        .from(taskReports)
        .where(eq(taskReports.taskId, id))
        .limit(1);

      // 4. Fetch Linked Property
      let propertyInfo: { id: string; title: string; address: string } | null = null;
      if (t.propertyId) {
        const [prop] = await db
          .select({
            id: properties.id,
            title: properties.title,
            address: properties.address,
          })
          .from(properties)
          .where(eq(properties.id, t.propertyId))
          .limit(1);
        if (prop) propertyInfo = prop;
      }

      // 5. Fetch Client Info
      let clientName: string | null = null;
      let clientEmail: string | null = null;
      let clientPhone: string | null = null;
      if (t.userId) {
        const [clientUser] = await db
          .select({ name: users.name, email: users.email, phone: users.phone })
          .from(users)
          .where(eq(users.id, t.userId))
          .limit(1);
        if (clientUser) {
          clientName = clientUser.name || clientUser.email?.split("@")[0] || null;
          clientEmail = isAdmin ? clientUser.email : null;
          clientPhone = isAdmin ? clientUser.phone : null;
        }
      }

      // 6. Dual-Price Economics & Legacy Property Oversight Normalization
      // If an existing PROPERTY_OVERSITE / property-intel task still had legacy AUTO_STANDARD ₦15,000 / 24h in DB, normalize it to SUBSCRIPTION_INCLUDED (₦0 client charge, 72h agent target / 7-day baseline window)
      const isLegacyPropertyIntel =
        (t.moduleType === "PROPERTY_OVERSITE" && Boolean(t.propertyId)) ||
        Boolean((t.formData as any)?.isPropertyIntelTask);

      if (
        isLegacyPropertyIntel &&
        t.pricingMode !== "SUBSCRIPTION_INCLUDED" &&
        t.pricingMode !== "ADMIN_MANUAL"
      ) {
        t.pricingMode = "SUBSCRIPTION_INCLUDED";
        t.quoteStatus = "INCLUDED_IN_SUBSCRIPTION";
        t.priceNgn = "0";
        if (!t.agentTargetHours || t.agentTargetHours === 24) {
          t.agentTargetHours = 72;
          t.clientPromisedHours = 168;
        }
        await db
          .update(tasks)
          .set({
            pricingMode: "SUBSCRIPTION_INCLUDED",
            quoteStatus: "INCLUDED_IN_SUBSCRIPTION",
            priceNgn: "0",
            agentTargetHours: t.agentTargetHours,
            clientPromisedHours: t.clientPromisedHours,
          })
          .where(eq(tasks.id, t.id))
          .catch(() => {});
      }

      const dual = resolveTaskDualPricing(t);
      const visiblePriceNgn = isAgent ? dual.agentPayoutNgn : dual.clientPriceNgn;

      const taskData = {
        ...t,
        moduleType: t.moduleType as TaskModule,
        status: t.status as TaskStatus,
        priority: t.priority ?? "normal",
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
        agentName: agentData?.name || null,
        agentCode: agentData?.badge || null,
        agent: agentData,
        clientName: isAgent ? "Oversite Client" : clientName,
        clientEmail,
        clientPhone,
        milestones: enrichedMilestones,
        executionBlueprint,
        report: dbReport || null,
        propertyDetails: propertyInfo,
      };

      return NextResponse.json<ApiResponse<typeof taskData>>({
        success: true,
        data: taskData,
      });
    } catch (error) {
      console.error("GET /api/v1/tasks/:id error:", error);
      return NextResponse.json(
        { success: false, error: { code: "INTERNAL_ERROR", message: (error as Error).message } },
        { status: 500 }
      );
    }
  }
);

export const PATCH = withAuth<{ id: string }>(
  async (req: NextRequest, { user, params }) => {
    try {
      const { id } = await params;
      const body = await req.json();
      const db = await getDbReady();

      const { executionBlueprint, ...rest } = body;
      const updates: Record<string, any> = {
        ...rest,
        updatedAt: new Date(),
      };

      if (executionBlueprint && typeof executionBlueprint === "object") {
        if (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN") {
          return NextResponse.json(
            { success: false, error: { code: "FORBIDDEN", message: "Admin access required" } },
            { status: 403 }
          );
        }
        const [existing] = await db
          .select({ formData: tasks.formData })
          .from(tasks)
          .where(eq(tasks.id, id))
          .limit(1);

        const existingFormData =
          existing?.formData && typeof existing.formData === "object"
            ? { ...(existing.formData as Record<string, any>) }
            : {};

        existingFormData.executionBlueprint = {
          ...executionBlueprint,
          adminStructuredAt: new Date().toISOString(),
        };
        if (Array.isArray(executionBlueprint.expectedAgentInputs)) {
          existingFormData.expectedAgentInputs = executionBlueprint.expectedAgentInputs;
        }
        if (Array.isArray(executionBlueprint.deliverablesChecklist)) {
          existingFormData.deliverablesChecklist = executionBlueprint.deliverablesChecklist;
        }

        updates.formData = existingFormData;
        if (executionBlueprint.operationalBrief) {
          updates.description = executionBlueprint.operationalBrief;
        }
      }

      await db.update(tasks).set(updates).where(eq(tasks.id, id));

      return NextResponse.json<ApiResponse<{ updated: boolean }>>({
        success: true,
        data: { updated: true },
        message: "Task structure updated successfully.",
      });
    } catch (error) {
      return NextResponse.json(
        { success: false, error: { code: "INTERNAL_ERROR", message: (error as Error).message } },
        { status: 500 }
      );
    }
  }
);

export const DELETE = withAuth<{ id: string }>(
  async (_req: NextRequest, { user, params }) => {
    try {
      const { id } = await params;
      const db = await getDbReady();

      if (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN") {
        return NextResponse.json(
          {
            success: false,
            error: { code: "FORBIDDEN", message: "Only administrators can delete tasks." },
          },
          { status: 403 }
        );
      }

      if (user.role === "ADMIN") {
        const [dbAdmin] = await db
          .select({ role: users.role, isActive: users.isActive, accreditationDocuments: users.accreditationDocuments })
          .from(users)
          .where(eq(users.id, user.sub))
          .limit(1);

        const policy = dbAdmin ? extractAdminPolicy(dbAdmin) : null;
        if (!policy?.canDelete) {
          return NextResponse.json(
            {
              success: false,
              error: {
                code: "FORBIDDEN",
                message: "Your admin profile does not have Delete permission.",
              },
            },
            { status: 403 }
          );
        }
      }

      const existing = await db
        .select({
          id: tasks.id,
          userId: tasks.userId,
          agentId: tasks.agentId,
          title: tasks.title,
          priceNgn: tasks.priceNgn,
          pricingMode: tasks.pricingMode,
          quoteStatus: tasks.quoteStatus,
          formData: tasks.formData,
        })
        .from(tasks)
        .where(eq(tasks.id, id))
        .limit(1);

      if (existing.length === 0) {
        return NextResponse.json(
          { success: false, error: { code: "NOT_FOUND", message: "Task not found" } },
          { status: 404 }
        );
      }

      const targetTask = existing[0];
      const fd = (targetTask.formData as Record<string, any>) || {};
      const isSubIncluded =
        targetTask.pricingMode === "SUBSCRIPTION_INCLUDED" ||
        targetTask.quoteStatus === "INCLUDED_IN_SUBSCRIPTION" ||
        Boolean(fd.isSubscriptionIncluded);

      const creditsToRefund = isSubIncluded
        ? 0
        : typeof fd.creditsSpent === "number"
        ? fd.creditsSpent
        : Math.round(Number(targetTask.priceNgn || 0) / 1000);

      // Refund credits to end user if any credits were spent on this task
      if (creditsToRefund > 0 && targetTask.userId) {
        const [owner] = await db
          .select({ id: users.id, accreditationDocuments: users.accreditationDocuments })
          .from(users)
          .where(eq(users.id, targetTask.userId))
          .limit(1);

        if (owner) {
          const docs =
            owner.accreditationDocuments && typeof owner.accreditationDocuments === "object"
              ? { ...(owner.accreditationDocuments as Record<string, any>) }
              : {};
          docs.creditBalance = Number(docs.creditBalance || 0) + creditsToRefund;
          await db
            .update(users)
            .set({ accreditationDocuments: docs, updatedAt: new Date() })
            .where(eq(users.id, owner.id));
        }
      }

      // Clean up dependent records before deleting task
      await db.delete(taskMilestones).where(eq(taskMilestones.taskId, id));
      await db.delete(taskChats).where(eq(taskChats.taskId, id));
      await db.delete(taskReports).where(eq(taskReports.taskId, id));
      await db.delete(notifications).where(eq(notifications.taskId, id));
      await db.delete(payments).where(eq(payments.taskId, id));
      await db.delete(legalConsultations).where(eq(legalConsultations.taskId, id));
      await db.delete(dueDiligenceDossiers).where(eq(dueDiligenceDossiers.taskId, id));

      await db.delete(tasks).where(eq(tasks.id, id));

      // Notify the end user (and assigned operative if any) about task cancellation & any refunded credits
      await Promise.all([
        targetTask.userId
          ? notifyUser({
              userId: targetTask.userId,
              type: "ALERT",
              title:
                creditsToRefund > 0
                  ? `Task Cancelled & ${creditsToRefund} Credits Refunded`
                  : `Task Cancelled`,
              body:
                creditsToRefund > 0
                  ? `Your task "${targetTask.title}" has been cancelled. ${creditsToRefund} Oversite credits have been refunded to your credit balance.`
                  : `Your task "${targetTask.title}" has been cancelled.`,
              sendEmail: true,
              emailTemplate: "TASK_CANCELLED",
              emailBadgeText: "Task Cancelled",
              actionPath: "/dashboard/tasks",
              ctaLabel: "View My Tasks",
            })
          : Promise.resolve(),
        targetTask.agentId
          ? notifyUser({
              userId: targetTask.agentId,
              type: "ALERT",
              title: "Assigned Task Cancelled",
              body: `Task "${targetTask.title}" has been cancelled. No further field action is required.`,
              sendEmail: true,
              emailTemplate: "TASK_CANCELLED",
              emailBadgeText: "Task Cancelled",
              actionPath: "/agent/tasks",
              ctaLabel: "View Task Queue",
            })
          : Promise.resolve(),
      ]);

      return NextResponse.json<ApiResponse<{ deleted: boolean; id: string; creditsRefunded: number }>>({
        success: true,
        data: { deleted: true, id, creditsRefunded: creditsToRefund },
        message:
          creditsToRefund > 0
            ? `Task "${targetTask.title}" deleted. ${creditsToRefund} credits refunded & client notified.`
            : `Task "${targetTask.title}" deleted & client notified.`,
      });
    } catch (error) {
      console.error("DELETE /api/v1/tasks/:id error:", error);
      return NextResponse.json(
        { success: false, error: { code: "INTERNAL_ERROR", message: (error as Error).message } },
        { status: 500 }
      );
    }
  },
  { roles: ["ADMIN", "SUPER_ADMIN"] }
);
