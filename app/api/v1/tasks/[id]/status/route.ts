import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse } from "@/lib/types/api";
import { TaskStatus } from "@/lib/types/task";
import { getDbReady } from "@/lib/db/client";
import { tasks, notifications } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { notifyUser } from "@/lib/services/notificationService";

const ALLOWED_STATUSES: TaskStatus[] = [
  "DRAFT",
  "PENDING",
  "MATCHED",
  "AGENT_EN_ROUTE",
  "AGENT_ON_SITE",
  "IN_PROGRESS",
  "REPORT_SUBMITTED",
  "UNDER_REVIEW",
  "COMPLETED",
  "DISPUTED",
  "CANCELLED",
];

// PATCH /api/v1/tasks/:id/status — Operative dispatch status progression
export const PATCH = withAuth<{ id: string }>(
  async (req: NextRequest, { user, params }) => {
    try {
      const { id: taskId } = await params;
      const body = await req.json();
      const { status } = body;

      if (!status || !ALLOWED_STATUSES.includes(status)) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "VALIDATION_ERROR",
              message: `Invalid status. Must be one of: ${ALLOWED_STATUSES.join(", ")}`,
            },
          },
          { status: 400 }
        );
      }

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
      const isAssignedAgent = task.agentId === user.sub;

      if (!isAdmin && !isAssignedAgent) {
        return NextResponse.json(
          {
            success: false,
            error: { code: "FORBIDDEN", message: "Only the assigned operative or Task Control can update task progress." },
          },
          { status: 403 }
        );
      }

      const now = new Date();
      const isCompleted = status === "COMPLETED";

      const [updatedTask] = await db
        .update(tasks)
        .set({
          status: status as any,
          completedAt: isCompleted ? now : task.completedAt,
          updatedAt: now,
        })
        .where(eq(tasks.id, taskId))
        .returning();

      // Send institutional notification to User (and Agent when cancelled)
      let notifTitle = "Task Status Updated";
      let notifBody = `Your task "${task.title}" status has been updated to ${status.replace(/_/g, " ")}.`;
      let notifType: "TASK_UPDATE" | "ALERT" = "TASK_UPDATE";
      let sendEmailToUser = false;

      if (status === "AGENT_EN_ROUTE") {
        notifTitle = "Operative En Route";
        notifBody = `Your accredited Oversite field operative is en route for "${task.title}".`;
      } else if (status === "AGENT_ON_SITE") {
        notifTitle = "Operative On Site";
        notifBody = `Your accredited Oversite field operative has arrived on site for "${task.title}".`;
      } else if (status === "IN_PROGRESS") {
        notifTitle = "Inspection In Progress";
        notifBody = `On-site field work and evidence collection for "${task.title}" is currently underway.`;
      } else if (status === "CANCELLED") {
        notifTitle = "Task Cancelled";
        notifBody = `Your task "${task.title}" has been cancelled. Contact Oversite Support if you have questions.`;
        notifType = "ALERT";
        sendEmailToUser = true;
      } else if (status === "COMPLETED") {
        notifTitle = "Task Completed";
        notifBody = `Your task "${task.title}" has been marked as completed. View deliverables in your Oversite dashboard.`;
        sendEmailToUser = true;
      }

      await notifyUser({
        userId: task.userId,
        type: notifType,
        title: notifTitle,
        body: notifBody,
        taskId: task.id,
        sendEmail: sendEmailToUser,
        emailTemplate: status === "CANCELLED" ? "TASK_CANCELLED" : "TASK_UPDATE",
        emailBadgeText: status === "CANCELLED" ? "Task Cancelled" : "Task Update",
        actionPath: `/dashboard/tasks/${task.id}`,
        ctaLabel: "View Task",
      });

      if (status === "CANCELLED" && task.agentId && task.agentId !== user.sub) {
        await notifyUser({
          userId: task.agentId,
          type: "ALERT",
          title: "Assigned Task Cancelled",
          body: `Task "${task.title}" has been cancelled. No further field action is required.`,
          taskId: task.id,
          sendEmail: true,
          emailTemplate: "TASK_CANCELLED",
          emailBadgeText: "Task Cancelled",
          actionPath: `/agent/tasks`,
          ctaLabel: "View Tasks",
        });
      }

      return NextResponse.json<
        ApiResponse<{
          taskId: string;
          status: string;
          updatedAt: string;
        }>
      >({
        success: true,
        data: {
          taskId: updatedTask.id,
          status: updatedTask.status,
          updatedAt: updatedTask.updatedAt.toISOString(),
        },
        message: `Task progress advanced to ${status}.`,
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
  { roles: ["AGENT", "ADMIN", "SUPER_ADMIN"] }
);
