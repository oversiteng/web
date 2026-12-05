import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse } from "@/lib/types/api";
import { TaskChat } from "@/lib/types/task";
import { getDbReady } from "@/lib/db/client";
import { taskChats, taskMilestones, taskReports, tasks, users, notifications } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { extractMilestoneMeta } from "@/app/api/v1/tasks/[id]/milestones/route";
import { realtimeBridge } from "@/lib/realtime/websocketHandlers";
import { notifyUser } from "@/lib/services/notificationService";

// POST /api/v1/admin/chats/:messageId/moderate — Curate, Approve, Modify, or Reject intercepted message / milestone / report
export const POST = withAuth<{ messageId: string }>(
  async (req: NextRequest, { user, params }) => {
    try {
      const { messageId } = await params;
      const body = await req.json();
      const { action, refinedMessage, rejectionReason, generatePdf } = body;

      if (!action || !["APPROVE", "REFINE", "REJECT"].includes(action)) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "action is required and must be one of: 'APPROVE', 'REFINE', 'REJECT'.",
            },
          },
          { status: 400 }
        );
      }

      if (
        action === "REFINE" &&
        (!refinedMessage || typeof refinedMessage !== "string" || !refinedMessage.trim())
      ) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "refinedMessage is required when action is 'REFINE'.",
            },
          },
          { status: 400 }
        );
      }

      const db = await getDbReady();

      const existingMessages = await db
        .select()
        .from(taskChats)
        .where(eq(taskChats.id, messageId))
        .limit(1);

      if (existingMessages.length === 0) {
        return NextResponse.json(
          {
            success: false,
            error: { code: "NOT_FOUND", message: "Chat message not found." },
          },
          { status: 404 }
        );
      }

      const target = existingMessages[0];
      const now = new Date();

      // Check if this intercepted message is a structured MILESTONE_UPDATE / REPORT card
      let parsedCard: Record<string, any> | null = null;
      if (target.messageType === "MILESTONE_UPDATE" && target.message) {
        try {
          parsedCard = JSON.parse(target.message);
        } catch {
          parsedCard = null;
        }
      }

      let updatedStatus: "APPROVED_AS_IS" | "REFINED_BY_ADMIN" | "REJECTED";
      let finalModeratedMessage: string | null = target.moderatedMessage;
      let finalDisplayMessage: string | null = target.message;
      let finalRejectionReason: string | null = null;

      if (action === "APPROVE" || action === "REFINE") {
        updatedStatus = action === "APPROVE" ? "APPROVED_AS_IS" : "REFINED_BY_ADMIN";

        if (parsedCard) {
          if (action === "REFINE" && refinedMessage?.trim()) {
            parsedCard.stageDetails = refinedMessage.trim();
          }
          if (generatePdf) {
            parsedCard.pdfGenerated = true;
            parsedCard.pdfUrl = `/dashboard/tasks/${target.taskId}/report`;
          }
          const serialized = JSON.stringify(parsedCard);
          finalModeratedMessage = serialized;
          finalDisplayMessage = serialized;
        } else {
          const cleanText =
            action === "REFINE"
              ? refinedMessage.trim()
              : target.rawMessage || target.message;
          finalModeratedMessage = cleanText;
          finalDisplayMessage = cleanText;
        }

        // If this card references a milestone submission, promote the milestone to COMPLETED
        if (parsedCard?.milestoneId) {
          const [ms] = await db
            .select()
            .from(taskMilestones)
            .where(
              and(
                eq(taskMilestones.id, parsedCard.milestoneId),
                eq(taskMilestones.taskId, target.taskId)
              )
            )
            .limit(1);

          if (ms) {
            const meta = extractMilestoneMeta(ms.checklist);
            const isCompletionSubmission =
              parsedCard.cardType === "MILESTONE_SUBMISSION" ||
              parsedCard.cardType === "FINAL_SUBMISSION" ||
              parsedCard.requestedStatus === "COMPLETED" ||
              parsedCard.status === "Completed";

            await db
              .update(taskMilestones)
              .set({
                status: isCompletionSubmission ? "COMPLETED" : ms.status,
                completionPct: isCompletionSubmission ? 100 : ms.completionPct,
                description: parsedCard.stageDetails || ms.description,
                checklist: {
                  ...meta,
                  mediaUrls: Array.isArray(parsedCard.mediaUrls)
                    ? parsedCard.mediaUrls
                    : meta.mediaUrls,
                  agentNote: parsedCard.stageDetails || meta.agentNote,
                  pendingApproval: false,
                  pdfGenerated: Boolean(generatePdf) || meta.pdfGenerated,
                },
                updatedAt: now,
              })
              .where(eq(taskMilestones.id, ms.id));
          }
        }

        // If Admin opted to generate & send the PDF report to the end user
        if (generatePdf || parsedCard?.cardType === "FINAL_SUBMISSION") {
          const existingReports = await db
            .select()
            .from(taskReports)
            .where(eq(taskReports.taskId, target.taskId))
            .limit(1);

          let reportId = existingReports[0]?.id;

          if (existingReports.length > 0) {
            await db
              .update(taskReports)
              .set({
                status: "APPROVED",
                summary:
                  parsedCard?.stageDetails ||
                  existingReports[0].summary ||
                  "Official verification report compiled and approved by Oversite Admin.",
                pdfS3Key: `/api/v1/reports/${existingReports[0].id}/pdf?inline=1`,
                compiledBy: user.sub,
                compiledAt: now,
                updatedAt: now,
              })
              .where(eq(taskReports.id, existingReports[0].id));
          } else {
            const [insertedReport] = await db
              .insert(taskReports)
              .values({
                taskId: target.taskId,
                agentId: target.senderId,
                summary:
                  parsedCard?.stageDetails ||
                  finalDisplayMessage ||
                  "Official verification report compiled and approved by Oversite Admin.",
                findings: parsedCard?.stageDetails || finalDisplayMessage || null,
                status: "APPROVED",
                completionPct: 100,
                compiledBy: user.sub,
                compiledAt: now,
              })
              .returning({ id: taskReports.id });

            reportId = insertedReport?.id;
            if (reportId) {
              await db
                .update(taskReports)
                .set({ pdfS3Key: `/api/v1/reports/${reportId}/pdf?inline=1` })
                .where(eq(taskReports.id, reportId));
            }
          }

          if (parsedCard && reportId) {
            parsedCard.pdfGenerated = true;
            parsedCard.pdfUrl = `/api/v1/reports/${reportId}/pdf?inline=1`;
            const serializedWithPdf = JSON.stringify(parsedCard);
            finalModeratedMessage = serializedWithPdf;
            finalDisplayMessage = serializedWithPdf;
          }

          if (parsedCard?.cardType === "FINAL_SUBMISSION") {
            await db
              .update(tasks)
              .set({ status: "REPORT_SUBMITTED", updatedAt: now })
              .where(eq(tasks.id, target.taskId));
          }
        }
      } else {
        // REJECT
        updatedStatus = "REJECTED";
        finalRejectionReason =
          rejectionReason?.trim() ||
          "Submission / message rejected by Admin. Please review warning and resubmit.";

        if (parsedCard?.milestoneId) {
          const [ms] = await db
            .select()
            .from(taskMilestones)
            .where(eq(taskMilestones.id, parsedCard.milestoneId))
            .limit(1);
          if (ms) {
            const meta = extractMilestoneMeta(ms.checklist);
            await db
              .update(taskMilestones)
              .set({
                checklist: { ...meta, pendingApproval: false },
                updatedAt: now,
              })
              .where(eq(taskMilestones.id, ms.id));
          }
        }
      }

      const [updatedMessage] = await db
        .update(taskChats)
        .set({
          moderationStatus: updatedStatus,
          isModerated: true,
          moderatedMessage: finalModeratedMessage,
          message: finalDisplayMessage,
          moderatedBy: user.sub,
          moderatedAt: now,
          rejectionReason: finalRejectionReason,
        })
        .where(eq(taskChats.id, messageId))
        .returning();

      const result: TaskChat = {
        id: updatedMessage.id,
        taskId: updatedMessage.taskId,
        senderId: updatedMessage.senderId,
        receiverId: updatedMessage.receiverId,
        message: updatedMessage.message,
        rawMessage: updatedMessage.rawMessage || undefined,
        moderatedMessage: updatedMessage.moderatedMessage || undefined,
        fileUrl: updatedMessage.fileUrl,
        messageType: updatedMessage.messageType || "TEXT",
        isModerated: updatedMessage.isModerated,
        moderationStatus: updatedMessage.moderationStatus as any,
        moderatedBy: updatedMessage.moderatedBy || undefined,
        moderatedAt: updatedMessage.moderatedAt ? updatedMessage.moderatedAt.toISOString() : undefined,
        rejectionReason: updatedMessage.rejectionReason || undefined,
        createdAt: updatedMessage.createdAt.toISOString(),
      };

      // On REJECT, log a moderation strike/warning on the sender's account and notify them
      if (action === "REJECT") {
        try {
          const [senderRow] = await db
            .select({ id: users.id, accreditationDocuments: users.accreditationDocuments })
            .from(users)
            .where(eq(users.id, updatedMessage.senderId))
            .limit(1);

          if (senderRow) {
            const docs = (senderRow.accreditationDocuments as Record<string, any>) || {};
            const prevStrikes = Array.isArray(docs.moderationStrikes) ? docs.moderationStrikes : [];
            const nextStrikes = [
              {
                messageId: updatedMessage.id,
                taskId: updatedMessage.taskId,
                reason: finalRejectionReason || "Policy violation in task communication",
                issuedBy: user.sub,
                issuedAt: now.toISOString(),
              },
              ...prevStrikes,
            ];

            await db
              .update(users)
              .set({
                accreditationDocuments: {
                  ...docs,
                  moderationStrikes: nextStrikes,
                  warningCount: nextStrikes.length,
                },
                updatedAt: now,
              })
              .where(eq(users.id, senderRow.id));

            await db.insert(notifications).values({
              userId: senderRow.id,
              type: "ALERT",
              title: "Policy Warning Issued",
              body: `Your message was rejected (${finalRejectionReason || "Policy violation"}). Strike #${nextStrikes.length} has been recorded on your account.`,
              taskId: updatedMessage.taskId,
            });
          }
        } catch (strikeErr) {
          console.error("[Chat Moderate] Failed to record moderation strike:", strikeErr);
        }
      }

      // Broadcast moderation event in realtime via Redis pub/sub + SSE stream
      // When approved or refined, also publish as a live "message" event AND notify recipient!
      if (action === "APPROVE" || action === "REFINE") {
        realtimeBridge
          .publish({
            channel: `task:chat:${updatedMessage.taskId}`,
            event: "message",
            payload: result,
          })
          .catch((err) => console.error("[Chat Moderate Stream] Publish message error:", err));

        if (updatedMessage.receiverId && updatedMessage.receiverId !== updatedMessage.senderId) {
          const [taskRow] = await db
            .select({ id: tasks.id, title: tasks.title, agentId: tasks.agentId })
            .from(tasks)
            .where(eq(tasks.id, updatedMessage.taskId))
            .limit(1);

          const isToAgent = taskRow?.agentId === updatedMessage.receiverId;
          const displayBody =
            updatedMessage.moderatedMessage ||
            updatedMessage.message ||
            "You have a new message on your ongoing task.";
          const preview =
            displayBody.trim().startsWith("{")
              ? `New task update card on "${taskRow?.title || "your task"}"`
              : displayBody.length > 120
                ? `${displayBody.slice(0, 117)}...`
                : displayBody;

          await notifyUser({
            userId: updatedMessage.receiverId,
            type: "CHAT",
            title: `New Message: ${taskRow?.title || "Ongoing Task"}`,
            body: preview,
            taskId: updatedMessage.taskId,
            sendEmail: true,
            emailTemplate: "TASK_MESSAGE",
            emailBadgeText: "New Message",
            actionPath: isToAgent
              ? `/agent/messages/${updatedMessage.taskId}`
              : `/dashboard/tasks/${updatedMessage.taskId}/chat`,
            ctaLabel: "View Message",
          });
        }
      }

      realtimeBridge
        .publish({
          channel: `task:chat:${updatedMessage.taskId}`,
          event: "message_moderated",
          payload: result,
        })
        .catch((err) => console.error("[Chat Moderate Stream] Publish error:", err));

      return NextResponse.json<ApiResponse<TaskChat>>({
        success: true,
        data: result,
        message:
          action === "APPROVE"
            ? generatePdf
              ? "Approved, PDF generated, and delivered to end user."
              : "Approved and released to recipient."
            : action === "REFINE"
              ? "Modified by Admin and dispatched to recipient."
              : "Rejected with warning sent to sender.",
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

// DELETE /api/v1/admin/chats/:messageId/moderate — Remove/retract a chat message
export const DELETE = withAuth<{ messageId: string }>(
  async (_req: NextRequest, { params }) => {
    try {
      const { messageId } = await params;
      const db = await getDbReady();

      const [deleted] = await db
        .delete(taskChats)
        .where(eq(taskChats.id, messageId))
        .returning({ id: taskChats.id, taskId: taskChats.taskId });

      if (!deleted) {
        return NextResponse.json(
          {
            success: false,
            error: { code: "NOT_FOUND", message: "Chat message not found." },
          },
          { status: 404 }
        );
      }

      realtimeBridge
        .publish({
          channel: `task:chat:${deleted.taskId}`,
          event: "message_deleted",
          payload: { id: deleted.id, taskId: deleted.taskId },
        })
        .catch(() => null);

      return NextResponse.json({
        success: true,
        message: "Message removed from task thread.",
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
