import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { runDeadlineReminderSweep } from "@/lib/services/deadlineReminderService";

export const runtime = "nodejs";

/**
 * POST /api/v1/admin/reminders/sweep
 * Triggers an immediate deadline & SLA reminder sweep (3-day, 24h, overdue, acceptance expiring).
 */
export const POST = withAuth(
  async (_req: NextRequest) => {
    try {
      const summary = await runDeadlineReminderSweep();
      return NextResponse.json({
        success: true,
        data: summary,
        message: `Scanned ${summary.scanned} active tasks: sent ${summary.sent72h} 3-day, ${summary.sent24h} 24-hour, ${summary.sentOverdue} overdue, and ${summary.sentAcceptExpiring} acceptance reminders.`,
      });
    } catch (error) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "INTERNAL_ERROR",
            message: (error as Error).message,
          },
        },
        { status: 500 }
      );
    }
  },
  { roles: ["ADMIN", "SUPER_ADMIN"] }
);
