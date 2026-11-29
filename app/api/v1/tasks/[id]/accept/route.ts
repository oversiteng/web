import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse } from "@/lib/types/api";
import { getDbReady } from "@/lib/db/client";
import { tasks, users, notifications } from "@/db/schema";
import { eq } from "drizzle-orm";

// POST /api/v1/tasks/:id/accept — Verified field operative accepts / claims a task
export const POST = withAuth<{ id: string }>(
  async (req: NextRequest, { user, params }) => {
    try {
      const { id: taskId } = await params;
      const db = await getDbReady();
      const isAdmin = ["ADMIN", "SUPER_ADMIN"].includes(user.role);

      if (!isAdmin && user.role !== "AGENT") {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "FORBIDDEN",
              message: "Only verified field agents can accept tasks.",
            },
          },
          { status: 403 }
        );
      }

      if (!isAdmin) {
        const [agentUser] = await db
          .select({ kycStatus: users.kycStatus })
          .from(users)
          .where(eq(users.id, user.sub))
          .limit(1);

        if (!agentUser || agentUser.kycStatus !== "VERIFIED") {
          return NextResponse.json(
            {
              success: false,
              error: {
                code: "KYC_REQUIRED",
                message: "Your identity and KYC verification must be approved before accepting tasks.",
              },
            },
            { status: 403 }
          );
        }
      }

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

      // Check if already assigned to a different agent
      if (task.agentId && task.agentId !== user.sub && !isAdmin) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "CONFLICT",
              message: "This task has already been claimed or assigned to another operative.",
            },
          },
          { status: 409 }
        );
      }

      // Only PENDING or MATCHED tasks can be accepted (never unpaid DRAFT tasks)
      const acceptableStatuses = ["PENDING", "MATCHED"];
      if (!acceptableStatuses.includes(task.status) && task.agentId !== user.sub) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "INVALID_STATE",
              message: `Cannot accept task with status "${task.status}". Task must be pending or matched.`,
            },
          },
          { status: 400 }
        );
      }

      const assignedAgentId = user.role === "AGENT" ? user.sub : task.agentId || user.sub;
      const now = new Date();

      const [updatedTask] = await db
        .update(tasks)
        .set({
          agentId: assignedAgentId,
          status: "AGENT_EN_ROUTE",
          updatedAt: now,
        })
        .where(eq(tasks.id, taskId))
        .returning();

      await db.insert(notifications).values({
        userId: task.userId,
        type: "TASK_UPDATE",
        title: "Task In Progress",
        body: `Oversite has initiated field execution for "${task.title}".`,
        taskId: task.id,
      });

      return NextResponse.json<
        ApiResponse<{
          taskId: string;
          agentId: string | null;
          status: string;
          updatedAt: string;
        }>
      >({
        success: true,
        data: {
          taskId: updatedTask.id,
          agentId: updatedTask.agentId,
          status: updatedTask.status,
          updatedAt: updatedTask.updatedAt.toISOString(),
        },
        message: "Task accepted.",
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
