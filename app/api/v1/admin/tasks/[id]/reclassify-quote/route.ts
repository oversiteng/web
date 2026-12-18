import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { getDbReady } from "@/lib/db/client";
import { tasks } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  getPlatformPricingConfig,
  computeDerivedPricing,
  ensureOversiteHouseAgent,
} from "@/lib/services/pricingConfigService";
import { notifyUser } from "@/lib/services/notificationService";

export const runtime = "nodejs";

const EFFORT_MULTIPLIERS: Record<string, number> = {
  LIGHT: 0.8,
  STANDARD: 1.0,
  HEAVY: 1.25,
};

/**
 * POST /api/v1/admin/tasks/:id/reclassify-quote
 * Admin Task Triage, Module Re-Classification, Credit Quote Negotiation,
 * Fair Agent Effort Weighting, and One-Click House Agent Assignment.
 */
export const POST = withAuth<{ id: string }>(
  async (req: NextRequest, { user, params }) => {
    try {
      const { id: taskId } = await params;
      const body = await req.json();
      const {
        newModuleType,
        revisedTitle,
        revisedDescription,
        revisedLocationAddress,
        revisedCredits,
        creditAddons = [],
        clientExplanation,
        effortWeight, // "LIGHT" | "STANDARD" | "HEAVY"
        agentPayoutNgnOverride,
        assignToHouseAgent,
        internalAssigneeName,
        requireClientApproval = true,
      } = body;

      const db = await getDbReady();
      const [task] = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .limit(1);

      if (!task) {
        return NextResponse.json(
          { success: false, error: { code: "NOT_FOUND", message: "Task not found." } },
          { status: 404 }
        );
      }

      const config = await getPlatformPricingConfig();
      const derived = computeDerivedPricing(config);

      const effectiveModule = String(newModuleType || task.moduleType);
      const moduleInfo =
        derived.modules.find((m) => m.moduleType === effectiveModule) ||
        derived.modules[0];

      const prevFormData =
        task.formData && typeof task.formData === "object"
          ? { ...(task.formData as Record<string, any>) }
          : {};

      const previousCredits =
        typeof prevFormData.creditsRequired === "number"
          ? prevFormData.creditsRequired
          : Math.max(
              1,
              Math.round(Number(task.priceNgn || 0) / Math.max(1, config.creditValueNgn))
            );

      const addonsTotal = Array.isArray(creditAddons)
        ? creditAddons.reduce(
            (s: number, a: any) => s + Math.max(0, Math.round(Number(a?.credits || 0))),
            0
          )
        : 0;

      const nextCredits =
        typeof revisedCredits === "number" && revisedCredits > 0
          ? Math.round(revisedCredits)
          : moduleInfo.clientCredits + addonsTotal;

      const impliedNgnValue = nextCredits * config.creditValueNgn;

      // Compute Fair Agent Pay (Effort weight or explicit NGN override)
      const weightKey = String(effortWeight || "STANDARD").toUpperCase();
      const weightMult = EFFORT_MULTIPLIERS[weightKey] ?? 1.0;
      const computedAgentPay =
        typeof agentPayoutNgnOverride === "number" && agentPayoutNgnOverride > 0
          ? Math.round(agentPayoutNgnOverride)
          : Math.round(moduleInfo.defaultAgentPayoutNgn * weightMult);

      const agentPayPct =
        impliedNgnValue > 0
          ? Number(((computedAgentPay / impliedNgnValue) * 100).toFixed(1))
          : 0;
      const marginGuardrailWarning =
        agentPayPct > config.maxAgentPayoutCeilingPct
          ? `Warning: Agent pay (${agentPayPct}%) exceeds configured ${config.maxAgentPayoutCeilingPct}% ceiling.`
          : null;

      // Optional House Account ("Oversite Operations") assignment
      let nextAgentId = task.agentId;
      let houseAssigned = Boolean(prevFormData.isHouseAccountTask);
      if (assignToHouseAgent) {
        const house = await ensureOversiteHouseAgent();
        nextAgentId = house.userId;
        houseAssigned = true;
      }

      const nextTitle =
        typeof revisedTitle === "string" && revisedTitle.trim()
          ? revisedTitle.trim()
          : task.title;
      const nextDescription =
        typeof revisedDescription === "string"
          ? revisedDescription.trim()
          : task.description;
      const nextLocationAddress =
        typeof revisedLocationAddress === "string"
          ? revisedLocationAddress.trim() || null
          : task.locationAddress;

      const detailsChanged =
        nextTitle !== task.title ||
        nextDescription !== task.description ||
        nextLocationAddress !== task.locationAddress;
      const scopeChanged =
        effectiveModule !== task.moduleType ||
        nextCredits !== previousCredits ||
        detailsChanged;
      const needsClientApproval = Boolean(requireClientApproval && (scopeChanged || Boolean(clientExplanation?.trim())));
      const now = new Date();

      const nextFormData: Record<string, any> = {
        ...prevFormData,
        effortWeight: weightKey,
        agentPayoutNgn: computedAgentPay,
        isHouseAccountTask: houseAssigned,
        ...(internalAssigneeName !== undefined
          ? { internalAssigneeName: String(internalAssigneeName).trim() || null }
          : {}),
      };

      if (needsClientApproval) {
        nextFormData.pendingCreditQuote = {
          previousModuleType: task.moduleType,
          proposedModuleType: effectiveModule,
          proposedModuleLabel: moduleInfo.label,
          previousCredits,
          proposedCredits: nextCredits,
          creditDelta: nextCredits - previousCredits,
          creditAddons: Array.isArray(creditAddons) ? creditAddons : [],
          revisedTitle: nextTitle,
          revisedDescription: nextDescription,
          revisedLocationAddress: nextLocationAddress,
          explanation:
            String(clientExplanation || "").trim() ||
            `Oversite operations reviewed and updated your task scope under ${moduleInfo.label} (${nextCredits} Credits). Please review the updated details and milestones and confirm to proceed.`,
          proposedBy: user.sub,
          proposedAt: now.toISOString(),
          status: "AWAITING_CLIENT_APPROVAL",
        };
      } else {
        nextFormData.creditsRequired = nextCredits;
      }

      const [updated] = await db
        .update(tasks)
        .set({
          title: nextTitle,
          description: nextDescription,
          locationAddress: nextLocationAddress,
          ...(needsClientApproval
            ? {
                status: ["DRAFT", "PENDING", "UNDER_REVIEW"].includes(task.status)
                  ? ("UNDER_REVIEW" as any)
                  : task.status,
                quoteStatus: "AWAITING_CLIENT_APPROVAL",
              }
            : {
                moduleType: effectiveModule as any,
                priceNgn: String(impliedNgnValue),
                quoteStatus: "APPROVED",
              }),
          agentId: nextAgentId,
          formData: nextFormData,
          updatedAt: now,
        })
        .where(eq(tasks.id, taskId))
        .returning();

      // Notify Client strictly in CREDITS (never NGN cash) when scope/credits revised
      if (needsClientApproval && updated) {
        const delta = nextCredits - previousCredits;
        const deltaText =
          delta > 0
            ? ` (+${delta} additional credits)`
            : delta < 0
              ? ` (${delta} credits reduced)`
              : "";
        await notifyUser({
          userId: updated.userId,
          type: "TASK_UPDATE",
          title: `Scope & Credit Update: ${updated.title}`,
          body: `${nextFormData.pendingCreditQuote.explanation}\n\nRevised Cost: ${nextCredits} Credits${deltaText}. Please review and accept or cancel in your Oversite dashboard.`,
          taskId: updated.id,
          sendEmail: true,
          emailTemplate: "TASK_UPDATE",
          emailBadgeText: "Credit Quote Update",
          actionPath: `/dashboard/tasks/${updated.id}`,
          ctaLabel: "Review Credit Quote",
          metadata: {
            proposedCredits: nextCredits,
            proposedModuleType: effectiveModule,
          },
        });
      }

      return NextResponse.json({
        success: true,
        data: {
          taskId: updated.id,
          moduleType: updated.moduleType,
          quoteStatus: updated.quoteStatus,
          previousCredits,
          revisedCredits: nextCredits,
          impliedNgnValue,
          agentPayoutNgn: computedAgentPay,
          agentPayPct,
          marginGuardrailWarning,
          assignedToHouseAccount: houseAssigned,
          needsClientApproval,
        },
        message: needsClientApproval
          ? `Revised credit quote (${nextCredits} Credits) sent to client for approval.`
          : `Task weighting & assignment updated cleanly.`,
      });
    } catch (error) {
      return NextResponse.json(
        {
          success: false,
          error: { code: "INTERNAL_ERROR", message: (error as Error).message },
        },
        { status: 500 }
      );
    }
  },
  { roles: ["ADMIN", "SUPER_ADMIN"] }
);
