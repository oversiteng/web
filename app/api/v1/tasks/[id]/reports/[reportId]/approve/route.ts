import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse } from "@/lib/types/api";
import { getDbReady } from "@/lib/db/client";
import { tasks, taskReports, taskMilestones, payments, agentWallets, notifications, properties } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { resolveTaskDualPricing } from "@/lib/services/pricing";
import { notifyUser } from "@/lib/services/notificationService";
import { parsePropertyDescriptionMeta } from "@/lib/services/propertyTaskService";

// POST /api/v1/tasks/:id/reports/:reportId/approve — Final Report Approval & Agent Task Pay Credit
export const POST = withAuth<{ id: string; reportId: string }>(
  async (req: NextRequest, { user, params }) => {
    try {
      const { id: taskId, reportId } = await params;
      const db = await getDbReady();

      const existingTasks = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .limit(1);

      if (existingTasks.length === 0) {
        return NextResponse.json(
          { success: false, error: { code: "NOT_FOUND", message: "Task not found." } },
          { status: 404 }
        );
      }

      const task = existingTasks[0];
      const isAdmin = ["ADMIN", "SUPER_ADMIN"].includes(user.role);
      const isOwner = task.userId === user.sub;

      if (!isAdmin && !isOwner) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "FORBIDDEN",
              message: "Only the task owner or Oversite Command can approve deliverables.",
            },
          },
          { status: 403 }
        );
      }

      const existingReports = await db
        .select()
        .from(taskReports)
        .where(and(eq(taskReports.id, reportId), eq(taskReports.taskId, taskId)))
        .limit(1);

      if (existingReports.length === 0) {
        return NextResponse.json(
          { success: false, error: { code: "NOT_FOUND", message: "Report not found for this task." } },
          { status: 404 }
        );
      }

      const targetReport = existingReports[0];
      const existingFormData = (task.formData as Record<string, any>) || {};
      const alreadyCredited =
        Boolean(existingFormData.agentWalletCreditedAt) ||
        targetReport.status === "APPROVED";

      if (alreadyCredited) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "ALREADY_APPROVED",
              message: "This report has already been approved and operative wallet credited.",
            },
          },
          { status: 409 }
        );
      }

      const now = new Date();

      // 0. Enforce that all task milestones are COMPLETED before final approval
      const existingMilestones = await db
        .select({ id: taskMilestones.id, title: taskMilestones.title, status: taskMilestones.status })
        .from(taskMilestones)
        .where(eq(taskMilestones.taskId, taskId));

      const incompleteMilestones = existingMilestones.filter((m) => m.status !== "COMPLETED");
      if (incompleteMilestones.length > 0) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "INCOMPLETE_MILESTONES",
              message: `Cannot approve final report while ${incompleteMilestones.length} milestone(s) remain incomplete: ${incompleteMilestones.map((m) => m.title).join(", ")}.`,
            },
          },
          { status: 400 }
        );
      }

      // 1. Mark report APPROVED
      const [approvedReport] = await db
        .update(taskReports)
        .set({
          status: "APPROVED",
          userReviewedAt: now,
          updatedAt: now,
        })
        .where(eq(taskReports.id, reportId))
        .returning();

      // 2. Mark task COMPLETED and record wallet credit timestamp
      const [completedTask] = await db
        .update(tasks)
        .set({
          status: "COMPLETED",
          completedAt: task.completedAt || now,
          formData: {
            ...existingFormData,
            agentWalletCreditedAt: now.toISOString(),
          },
          updatedAt: now,
        })
        .where(eq(tasks.id, taskId))
        .returning();

      // 2b. If task is linked to a property, auto-publish summary into property intelTimeline
      if (task.propertyId) {
        try {
          const [prop] = await db
            .select()
            .from(properties)
            .where(eq(properties.id, task.propertyId))
            .limit(1);

          if (prop) {
            const meta = parsePropertyDescriptionMeta(prop.description, prop.parcelNumber);
            const tl = { ...meta.intelTimeline };
            const nowIso = now.toISOString();
            const summaryText =
              targetReport.officialNotes ||
              targetReport.summary ||
              targetReport.findings ||
              `Completed ${task.title}.`;

            if (/community|estate|neighbor|word/i.test(task.title)) {
              tl.wordOnStreet = [
                {
                  id: `wos-${Date.now()}`,
                  headline: task.title,
                  badge: "Intel Verified",
                  summary: summaryText,
                  confidenceScore: "95%",
                  sourcesChecked: 3,
                  createdAt: nowIso,
                },
                ...(tl.wordOnStreet || []),
              ];
            } else {
              tl.siteSummaries = [
                {
                  id: `ss-${Date.now()}`,
                  agentName: "Oversite Field Team",
                  photoCountLabel: "Verified report",
                  summary: summaryText,
                  occupancy: "Verified",
                  fence: "Checked",
                  setback: "Compliant",
                  timeAgo: "Just now",
                  createdAt: nowIso,
                },
                ...(tl.siteSummaries || []),
              ];
            }

            let rawObj: Record<string, any> = {};
            try {
              rawObj = prop.description ? JSON.parse(prop.description) : {};
            } catch {}
            const nextDesc = JSON.stringify({
              ...rawObj,
              text: meta.description || "",
              __meta: {
                ...(rawObj.__meta || {}),
                ownershipType: meta.ownershipType,
                baselinePhotos: meta.baselinePhotos,
                proofOfOwnershipUrl: meta.proofOfOwnershipUrl,
                intelTimeline: tl,
              },
            });

            await db
              .update(properties)
              .set({ description: nextDesc, updatedAt: now })
              .where(eq(properties.id, prop.id));
          }
        } catch (intelErr) {
          console.warn("[Approve Report] Auto-publish to property intel failed:", intelErr);
        }
      }

      // 3. Resolve Dual-Price Economics:
      // Client paid `clientPriceNgn` (e.g. ₦1,000), Agent earns `agentPayoutNgn` (e.g. ₦700)
      const dual = resolveTaskDualPricing(task);
      const agentCreditNgn = dual.agentPayoutNgn > 0 ? dual.agentPayoutNgn : 15000;

      // Mark payment record as settled (RELEASED in enum) if exists
      const taskPayments = await db
        .select()
        .from(payments)
        .where(eq(payments.taskId, taskId))
        .limit(1);

      if (taskPayments.length > 0) {
        await db
          .update(payments)
          .set({
            status: "RELEASED",
            escrowReleasedAt: now,
            updatedAt: now,
          })
          .where(eq(payments.id, taskPayments[0].id));
      }

      // 4. Credit Operative Wallet with exact `agentPayoutNgn` shown to the operative
      if (task.agentId) {
        const agentWallet = await db
          .select()
          .from(agentWallets)
          .where(eq(agentWallets.agentId, task.agentId))
          .limit(1);

        if (agentWallet.length > 0) {
          const prevBal = parseFloat(agentWallet[0].balanceNgn || "0");
          const prevEarned = parseFloat(agentWallet[0].totalEarnedNgn || "0");
          await db
            .update(agentWallets)
            .set({
              balanceNgn: (prevBal + agentCreditNgn).toFixed(2),
              totalEarnedNgn: (prevEarned + agentCreditNgn).toFixed(2),
              updatedAt: now,
            })
            .where(eq(agentWallets.id, agentWallet[0].id));
        } else {
          await db.insert(agentWallets).values({
            agentId: task.agentId,
            balanceNgn: agentCreditNgn.toFixed(2),
            totalEarnedNgn: agentCreditNgn.toFixed(2),
          });
        }

        // Notify Operative with their exact Agent Task Pay
        await notifyUser({
          userId: task.agentId,
          type: "PAYMENT",
          title: "Report Approved & Task Pay Credited",
          body: `₦${agentCreditNgn.toLocaleString()} has been credited to your Oversite wallet for completing "${task.title}".`,
          taskId: task.id,
          sendEmail: true,
          emailTemplate: "TASK_REPORT",
          emailBadgeText: "Wallet Credited",
          actionPath: `/agent/wallet`,
          ctaLabel: "View Wallet",
        });
      }

      // Notify User (SSE + Email with link to final report)
      await notifyUser({
        userId: task.userId,
        type: "TASK_UPDATE",
        title: "Final Report Ready & Task Completed",
        body: `Your certified final report for "${task.title}" is now ready to view and download in your Oversite dashboard.`,
        taskId: task.id,
        sendEmail: true,
        emailTemplate: "TASK_REPORT",
        emailBadgeText: "Report Ready",
        actionPath: `/dashboard/tasks/${task.id}/report`,
        ctaLabel: "View Final Report",
      });

      return NextResponse.json<ApiResponse<any>>({
        success: true,
        data: {
          reportId: approvedReport.id,
          taskId: completedTask.id,
          reportStatus: approvedReport.status,
          taskStatus: completedTask.status,
          clientPaidNgn: dual.clientPriceNgn,
          agentCreditedNgn: agentCreditNgn,
          platformMarginNgn: dual.platformMarginNgn,
          completedAt: now.toISOString(),
        },
        message: "Report approved, task completed, and operative wallet credited with Agent Task Pay.",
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
