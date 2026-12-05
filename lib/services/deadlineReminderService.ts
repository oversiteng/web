import { getDbReady } from "@/lib/db/client";
import { tasks } from "@/db/schema";
import { eq, notInArray } from "drizzle-orm";
import { notifyUser, notifyAdmins } from "@/lib/services/notificationService";

export interface DeadlineSweepSummary {
  scanned: number;
  sent72h: number;
  sent24h: number;
  sentOverdue: number;
  sentAcceptExpiring: number;
  ranAt: string;
}

const TERMINAL_STATUSES = ["COMPLETED", "CANCELLED", "DRAFT"] as const;

/**
 * Idempotent SLA & Deadline Reminder Sweep:
 * - 3-Day Deadline Reminder (<= 72h remaining, > 24h)
 * - 24-Hour Deadline Reminder (<= 24h remaining, > 0h)
 * - Task Due / Overdue Alert (past clientPromisedDeliveryDate)
 * - Acceptance Window Expiring (<= 30m left for MATCHED tasks)
 *
 * Tracks fired keys inside `task.formData.remindersSent` so each reminder
 * is sent at most once per task.
 */
export async function runDeadlineReminderSweep(): Promise<DeadlineSweepSummary> {
  const db = await getDbReady();
  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  const summary: DeadlineSweepSummary = {
    scanned: 0,
    sent72h: 0,
    sent24h: 0,
    sentOverdue: 0,
    sentAcceptExpiring: 0,
    ranAt: nowIso,
  };

  const activeTasks = await db
    .select()
    .from(tasks)
    .where(notInArray(tasks.status, [...TERMINAL_STATUSES]));

  summary.scanned = activeTasks.length;

  for (const task of activeTasks) {
    const formData =
      task.formData && typeof task.formData === "object"
        ? { ...(task.formData as Record<string, any>) }
        : {};
    const remindersSent: Record<string, string> =
      formData.remindersSent && typeof formData.remindersSent === "object"
        ? { ...(formData.remindersSent as Record<string, string>) }
        : {};

    let dirty = false;

    // 1. Check clientPromisedDeliveryDate (3-day, 24-hour, and overdue)
    if (task.clientPromisedDeliveryDate) {
      const dueDate = new Date(task.clientPromisedDeliveryDate);
      const dueMs = dueDate.getTime();
      if (!Number.isNaN(dueMs)) {
        const hoursLeft = (dueMs - nowMs) / (60 * 60 * 1000);
        const dueFormatted = dueDate.toLocaleString("en-NG", {
          dateStyle: "medium",
          timeStyle: "short",
        });

        // A. Overdue / Due Now
        if (hoursLeft <= 0 && !remindersSent.OVERDUE) {
          remindersSent.OVERDUE = nowIso;
          dirty = true;
          summary.sentOverdue += 1;

          await Promise.all([
            task.agentId
              ? notifyUser({
                  userId: task.agentId,
                  type: "ALERT",
                  title: `Task Due / Overdue: ${task.title}`,
                  body: `The delivery deadline (${dueFormatted}) for "${task.title}" has passed. Please submit your report or update status immediately.`,
                  taskId: task.id,
                  sendEmail: true,
                  emailTemplate: "TASK_DEADLINE",
                  emailBadgeText: "Task Overdue",
                  actionPath: `/agent/tasks/${task.id}`,
                  ctaLabel: "Open Task",
                })
              : Promise.resolve(),
            notifyUser({
              userId: task.userId,
              type: "TASK_UPDATE",
              title: `Delivery Deadline Reached: ${task.title}`,
              body: `Your task "${task.title}" has reached its target delivery window (${dueFormatted}). Oversite Operations is prioritizing completion.`,
              taskId: task.id,
              sendEmail: false,
              actionPath: `/dashboard/tasks/${task.id}`,
            }),
            notifyAdmins({
              type: "ALERT",
              title: `SLA Overdue Alert: ${task.title}`,
              body: `Task "${task.title}" (status: ${task.status}) is past its promised delivery deadline (${dueFormatted}).`,
              taskId: task.id,
              sendEmail: true,
              emailTemplate: "TASK_DEADLINE",
              emailBadgeText: "SLA Overdue",
              actionPath: `/admin/tasks/${task.id}`,
              ctaLabel: "Intervene on Task",
            }),
          ]);
        }
        // B. 24-Hour Deadline Reminder
        else if (hoursLeft > 0 && hoursLeft <= 24 && !remindersSent.DUE_24H) {
          remindersSent.DUE_24H = nowIso;
          dirty = true;
          summary.sent24h += 1;

          await Promise.all([
            task.agentId
              ? notifyUser({
                  userId: task.agentId,
                  type: "ALERT",
                  title: `24-Hour Deadline Reminder: ${task.title}`,
                  body: `"${task.title}" is due in less than 24 hours (${dueFormatted}). Ensure all milestones and field reports are submitted on time.`,
                  taskId: task.id,
                  sendEmail: true,
                  emailTemplate: "TASK_DEADLINE",
                  emailBadgeText: "Due in 24 Hours",
                  actionPath: `/agent/tasks/${task.id}`,
                  ctaLabel: "Complete Task",
                })
              : Promise.resolve(),
            notifyUser({
              userId: task.userId,
              type: "TASK_UPDATE",
              title: `Upcoming Delivery (24h): ${task.title}`,
              body: `Your task "${task.title}" is scheduled for delivery by ${dueFormatted}.`,
              taskId: task.id,
              sendEmail: true,
              emailTemplate: "TASK_DEADLINE",
              emailBadgeText: "24h Reminder",
              actionPath: `/dashboard/tasks/${task.id}`,
              ctaLabel: "Track Progress",
            }),
          ]);
        }
        // C. 3-Day (72-Hour) Deadline Reminder
        else if (hoursLeft > 24 && hoursLeft <= 72 && !remindersSent.DUE_72H) {
          remindersSent.DUE_72H = nowIso;
          dirty = true;
          summary.sent72h += 1;

          await Promise.all([
            task.agentId
              ? notifyUser({
                  userId: task.agentId,
                  type: "TASK_UPDATE",
                  title: `3-Day Deadline Reminder: ${task.title}`,
                  body: `Reminder: "${task.title}" is due in 3 days (${dueFormatted}). Plan your site visit and deliverables accordingly.`,
                  taskId: task.id,
                  sendEmail: true,
                  emailTemplate: "TASK_DEADLINE",
                  emailBadgeText: "3-Day Reminder",
                  actionPath: `/agent/tasks/${task.id}`,
                  ctaLabel: "View Task",
                })
              : Promise.resolve(),
            notifyUser({
              userId: task.userId,
              type: "TASK_UPDATE",
              title: `3-Day Delivery Reminder: ${task.title}`,
              body: `Your task "${task.title}" has an expected delivery deadline of ${dueFormatted} (within 3 days).`,
              taskId: task.id,
              sendEmail: true,
              emailTemplate: "TASK_DEADLINE",
              emailBadgeText: "3-Day Reminder",
              actionPath: `/dashboard/tasks/${task.id}`,
              ctaLabel: "Track Task",
            }),
          ]);
        }
      }
    }

    // 2. Check Agent Acceptance Window Expiring (<= 30 minutes left on MATCHED tasks)
    if (
      task.status === "MATCHED" &&
      task.agentId &&
      formData.acceptanceDeadline &&
      !remindersSent.ACCEPT_EXPIRING_30M
    ) {
      const acceptMs = new Date(String(formData.acceptanceDeadline)).getTime();
      if (!Number.isNaN(acceptMs)) {
        const minsLeft = (acceptMs - nowMs) / (60 * 1000);
        if (minsLeft > 0 && minsLeft <= 30) {
          remindersSent.ACCEPT_EXPIRING_30M = nowIso;
          dirty = true;
          summary.sentAcceptExpiring += 1;

          await notifyUser({
            userId: task.agentId,
            type: "ALERT",
            title: `Action Needed: Accept "${task.title}"`,
            body: `You have under 30 minutes left to accept "${task.title}" before it is released back to the dispatch pool.`,
            taskId: task.id,
            sendEmail: true,
            emailTemplate: "TASK_DEADLINE",
            emailBadgeText: "Acceptance Expiring",
            actionPath: `/agent/tasks/${task.id}`,
            ctaLabel: "Accept Now",
          });
        }
      }
    }

    if (dirty) {
      await db
        .update(tasks)
        .set({
          formData: {
            ...formData,
            remindersSent,
          },
          updatedAt: now,
        })
        .where(eq(tasks.id, task.id));
    }
  }

  return summary;
}
