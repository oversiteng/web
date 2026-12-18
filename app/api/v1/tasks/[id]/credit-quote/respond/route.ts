import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { getDbReady } from "@/lib/db/client";
import { tasks } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  spendCredits,
  refundTaskCredits,
} from "@/lib/services/creditLedgerService";
import { getPlatformPricingConfig } from "@/lib/services/pricingConfigService";
import { notifyAdmins, notifyUser } from "@/lib/services/notificationService";

export const runtime = "nodejs";

/**
 * POST /api/v1/tasks/:id/credit-quote/respond
 * Client accepts or declines an Admin-proposed module re-classification & revised credit quote.
 * Body: { action: "ACCEPT" | "DECLINE" }
 */
export const POST = withAuth<{ id: string }>(
  async (req: NextRequest, { user, params }) => {
    try {
      const { id: taskId } = await params;
      const body = await req.json().catch(() => ({}));
      const action = String(body.action || "").toUpperCase();

      if (action !== "ACCEPT" && action !== "DECLINE") {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "action must be 'ACCEPT' or 'DECLINE'.",
            },
          },
          { status: 400 }
        );
      }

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

      const isAdmin = ["ADMIN", "SUPER_ADMIN"].includes(user.role);
      if (!isAdmin && task.userId !== user.sub) {
        return NextResponse.json(
          { success: false, error: { code: "FORBIDDEN", message: "Not authorized." } },
          { status: 403 }
        );
      }

      const fd =
        task.formData && typeof task.formData === "object"
          ? { ...(task.formData as Record<string, any>) }
          : {};
      const pendingQuote = fd.pendingCreditQuote;

      if (!pendingQuote || pendingQuote.status !== "AWAITING_CLIENT_APPROVAL") {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "NO_PENDING_QUOTE",
              message: "There is no pending credit quote on this task.",
            },
          },
          { status: 400 }
        );
      }

      const config = await getPlatformPricingConfig();
      const now = new Date();

      if (action === "ACCEPT") {
        const delta = Number(pendingQuote.creditDelta || 0);

        if (delta > 0) {
          const spendRes = await spendCredits({
            userId: task.userId,
            amount: delta,
            taskId: task.id,
            note: `Accepted revised credit quote (+${delta} credits) for "${task.title}".`,
          });
          if (!spendRes.success) {
            return NextResponse.json(
              {
                success: false,
                error: {
                  code: "INSUFFICIENT_CREDITS",
                  message: spendRes.error,
                },
                data: { requiredAdditionalCredits: delta },
              },
              { status: 402 }
            );
          }
        } else if (delta < 0) {
          await refundTaskCredits({
            userId: task.userId,
            taskId: task.id,
            creditsSpent: Math.abs(delta),
            stage: "PRE_ASSIGN",
            reason: `Credit reduction (${Math.abs(delta)} credits returned) on revised quote for "${task.title}".`,
          });
        }

        const nextCredits = Number(pendingQuote.proposedCredits || 0);
        const impliedNgn = nextCredits * config.creditValueNgn;

        await db
          .update(tasks)
          .set({
            moduleType: pendingQuote.proposedModuleType,
            priceNgn: String(impliedNgn),
            quoteStatus: "ACCEPTED",
            status: ["DRAFT", "UNDER_REVIEW"].includes(task.status)
              ? ("PENDING" as any)
              : task.status,
            formData: {
              ...fd,
              creditsRequired: nextCredits,
              creditsSpent: nextCredits,
              pendingCreditQuote: {
                ...pendingQuote,
                status: "ACCEPTED",
                respondedAt: now.toISOString(),
              },
            },
            updatedAt: now,
          })
          .where(eq(tasks.id, task.id));

        await notifyAdmins({
          type: "TASK_UPDATE",
          title: `Credit Quote Accepted: ${task.title}`,
          body: `Client accepted the revised quote (${pendingQuote.proposedModuleLabel} · ${nextCredits} Credits). Ready for dispatch.`,
          taskId: task.id,
          actionPath: `/admin/tasks/${task.id}`,
          ctaLabel: "Dispatch Task",
        });

        return NextResponse.json({
          success: true,
          data: {
            taskId: task.id,
            moduleType: pendingQuote.proposedModuleType,
            creditsRequired: nextCredits,
            quoteStatus: "ACCEPTED",
          },
          message: `Revised scope accepted (${nextCredits} Credits). Your task is queued for dispatch.`,
        });
      }

      // DECLINE -> Cancel pre-dispatch and refund 100% of initially reserved credits
      const initialCredits = Number(
        fd.creditsSpent || pendingQuote.previousCredits || 0
      );
      const refund =
        initialCredits > 0
          ? await refundTaskCredits({
              userId: task.userId,
              taskId: task.id,
              creditsSpent: initialCredits,
              stage: "PRE_ASSIGN",
              reason: `Client declined revised credit quote for "${task.title}" — 100% refund.`,
            })
          : { refundedCredits: 0, refundPct: 100 };

      await db
        .update(tasks)
        .set({
          status: "CANCELLED",
          quoteStatus: "DECLINED",
          formData: {
            ...fd,
            pendingCreditQuote: {
              ...pendingQuote,
              status: "DECLINED",
              respondedAt: now.toISOString(),
            },
          },
          updatedAt: now,
        })
        .where(eq(tasks.id, task.id));

      await Promise.all([
        notifyUser({
          userId: task.userId,
          type: "TASK_UPDATE",
          title: `Task Cancelled & ${refund.refundedCredits} Credits Returned`,
          body: `You declined the revised scope for "${task.title}". ${refund.refundedCredits} credits have been returned to your credit balance.`,
          taskId: task.id,
          actionPath: "/billing",
        }),
        notifyAdmins({
          type: "TASK_UPDATE",
          title: `Credit Quote Declined: ${task.title}`,
          body: `Client declined the revised credit quote and cancelled "${task.title}".`,
          taskId: task.id,
          actionPath: `/admin/tasks/${task.id}`,
        }),
      ]);

      return NextResponse.json({
        success: true,
        data: {
          taskId: task.id,
          status: "CANCELLED",
          refundedCredits: refund.refundedCredits,
        },
        message: `Task cancelled and ${refund.refundedCredits} credits refunded.`,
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
  }
);
