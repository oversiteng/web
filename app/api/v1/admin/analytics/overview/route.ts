import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse } from "@/lib/types/api";
import { getDbReady } from "@/lib/db/client";
import {
  tasks,
  users,
  agentProfiles,
  taskReports,
  payments,
  taskChats,
  agentWallets,
} from "@/db/schema";
import { eq, inArray, sql, desc } from "drizzle-orm";
import { resolveTaskDualPricing } from "@/lib/services/pricing";

export interface AdminAnalyticsData {
  totalGmvNgn: number;
  totalClientRevenueNgn: number;
  totalAgentPayoutsNgn: number;
  netPlatformMarginNgn: number;
  activeGroundTasks: number;
  verifiedAgentsCount: number;
  onlineAgentsCount: number;
  pendingQaAudits: number;
  pendingQuotesCount: number;
  pendingChatsCount: number;
  pendingKycCount: number;
  activeDisputesCount: number;
  moduleUtilization: { name: string; count: number; pct: number }[];
  recentActivityStream: {
    id: string;
    time: string;
    desc: string;
    status: string;
    moduleType: string;
    clientPriceNgn: number;
    agentPayoutNgn: number;
  }[];
}

export const GET = withAuth(
  async (req: NextRequest) => {
    try {
      const db = await getDbReady();

      // 1. Total Client Revenue (direct payments + Credit-backed task revenue)
      const [gmvResult, taskRevResult] = await Promise.all([
        db
          .select({
            totalGmv: sql<string>`COALESCE(SUM(CAST(${payments.amountNgn} AS NUMERIC)), 0)`,
          })
          .from(payments)
          .where(inArray(payments.status, ["CAPTURED", "RELEASED", "AUTHORIZED"])),
        db
          .select({
            totalTaskValue: sql<string>`COALESCE(SUM(CAST(${tasks.priceNgn} AS NUMERIC)), 0)`,
          })
          .from(tasks)
          .where(
            inArray(tasks.status, [
              "PENDING",
              "MATCHED",
              "AGENT_EN_ROUTE",
              "AGENT_ON_SITE",
              "IN_PROGRESS",
              "REPORT_SUBMITTED",
              "UNDER_REVIEW",
              "COMPLETED",
            ])
          ),
      ]);

      const directPaymentsNgn = parseFloat(gmvResult[0]?.totalGmv || "0");
      const taskValueNgn = parseFloat(taskRevResult[0]?.totalTaskValue || "0");
      const totalClientRevenueNgn = Math.max(directPaymentsNgn, taskValueNgn);

      // 2. Total Agent Payouts Credited across agentWallets
      const walletsResult = await db
        .select({
          totalCredited: sql<string>`COALESCE(SUM(CAST(${agentWallets.totalEarnedNgn} AS NUMERIC)), 0)`,
        })
        .from(agentWallets);
      const totalAgentPayoutsNgn = parseFloat(walletsResult[0]?.totalCredited || "0");

      const netPlatformMarginNgn = Math.max(0, totalClientRevenueNgn - totalAgentPayoutsNgn);

      // 3. Active Ground Tasks
      const activeTasksResult = await db
        .select({ count: sql<number>`count(*)` })
        .from(tasks)
        .where(
          inArray(tasks.status, [
            "PENDING",
            "MATCHED",
            "AGENT_EN_ROUTE",
            "AGENT_ON_SITE",
            "IN_PROGRESS",
            "REPORT_SUBMITTED",
          ])
        );
      const activeGroundTasks = Number(activeTasksResult[0]?.count || 0);

      // 4. Verified Field Agents & Online Agents
      const verifiedAgentsResult = await db
        .select({ count: sql<number>`count(*)` })
        .from(users)
        .where(sql`${users.role} = 'AGENT' AND ${users.kycStatus} = 'VERIFIED'`);
      const verifiedAgentsCount = Number(verifiedAgentsResult[0]?.count || 0);

      const onlineAgentsResult = await db
        .select({ count: sql<number>`count(*)` })
        .from(agentProfiles)
        .where(eq(agentProfiles.isAvailable, true));
      const onlineAgentsCount = Number(onlineAgentsResult[0]?.count || 0);

      // 4b. High-level Platform Counts (Total Users, Total Agents, In-Progress Tasks, Completed Tasks)
      const [
        totalUsersRes,
        totalAgentsRes,
        inProgressTasksRes,
        completedTasksRes,
      ] = await Promise.all([
        db
          .select({ count: sql<number>`count(*)` })
          .from(users)
          .where(eq(users.role, "USER")),
        db
          .select({ count: sql<number>`count(*)` })
          .from(users)
          .where(eq(users.role, "AGENT")),
        db
          .select({ count: sql<number>`count(*)` })
          .from(tasks)
          .where(
            inArray(tasks.status, [
              "MATCHED",
              "AGENT_EN_ROUTE",
              "AGENT_ON_SITE",
              "IN_PROGRESS",
              "REPORT_SUBMITTED",
              "UNDER_REVIEW",
            ])
          ),
        db
          .select({ count: sql<number>`count(*)` })
          .from(tasks)
          .where(eq(tasks.status, "COMPLETED")),
      ]);

      const totalUsersCount = Number(totalUsersRes[0]?.count || 0);
      const totalAgentsCount = Number(totalAgentsRes[0]?.count || 0);
      const tasksInProgressCount = Number(inProgressTasksRes[0]?.count || 0);
      const completedTasksCount = Number(completedTasksRes[0]?.count || 0);

      // 5. Actionable Queue Counters
      const [
        pendingQaResult,
        pendingQuotesResult,
        pendingChatsResult,
        pendingKycResult,
        activeDisputesResult,
      ] = await Promise.all([
        db
          .select({ count: sql<number>`count(*)` })
          .from(taskReports)
          .where(eq(taskReports.status, "SUBMITTED")),
        db
          .select({ count: sql<number>`count(*)` })
          .from(tasks)
          .where(inArray(tasks.quoteStatus, ["PENDING_ADMIN_PRICE", "COUNTER_OFFER"])),
        db
          .select({ count: sql<number>`count(*)` })
          .from(taskChats)
          .where(eq(taskChats.moderationStatus, "PENDING_REVIEW")),
        db
          .select({ count: sql<number>`count(*)` })
          .from(users)
          .where(inArray(users.kycStatus, ["SUBMITTED", "PENDING"])),
        db
          .select({ count: sql<number>`count(*)` })
          .from(tasks)
          .where(eq(tasks.status, "DISPUTED")),
      ]);

      const pendingQaAudits = Number(pendingQaResult[0]?.count || 0);
      const pendingQuotesCount = Number(pendingQuotesResult[0]?.count || 0);
      const pendingChatsCount = Number(pendingChatsResult[0]?.count || 0);
      const pendingKycCount = Number(pendingKycResult[0]?.count || 0);
      const activeDisputesCount = Number(activeDisputesResult[0]?.count || 0);

      // 6. Module Utilization
      const moduleCounts = await db
        .select({
          module: tasks.moduleType,
          count: sql<number>`count(*)`,
        })
        .from(tasks)
        .groupBy(tasks.moduleType);

      const totalTasksAll = moduleCounts.reduce((acc, curr) => acc + Number(curr.count), 0);
      const moduleUtilization = moduleCounts.map((m) => {
        const count = Number(m.count);
        const pct = totalTasksAll > 0 ? Math.round((count / totalTasksAll) * 100) : 0;
        return {
          name: m.module.replace(/_/g, " "),
          count,
          pct,
        };
      });

      // 7. Real Trend Series (12m, 30d, 7d) from actual DB createdAt timestamps
      const [allTaskDates, allAgentDates] = await Promise.all([
        db.select({ createdAt: tasks.createdAt }).from(tasks),
        db
          .select({ createdAt: users.createdAt })
          .from(users)
          .where(eq(users.role, "AGENT")),
      ]);

      const now = new Date();
      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

      const buildSeries = (dates: { createdAt: Date }[]) => {
        // 12m (current year Jan..Dec)
        const year = now.getFullYear();
        const m12 = monthNames.map((label, mIdx) => ({
          label,
          value: dates.filter((d) => {
            const dt = new Date(d.createdAt);
            return dt.getFullYear() === year && dt.getMonth() === mIdx;
          }).length,
        }));

        // 30d (4 weekly buckets W1..W4 ending today)
        const msDay = 86400000;
        const m30 = [0, 1, 2, 3].map((wIdx) => {
          const startMs = now.getTime() - (4 - wIdx) * 7 * msDay;
          const endMs = now.getTime() - (3 - wIdx) * 7 * msDay;
          return {
            label: `W${wIdx + 1}`,
            value: dates.filter((d) => {
              const t = new Date(d.createdAt).getTime();
              return t >= startMs && t < endMs;
            }).length,
          };
        });

        // 7d (last 7 days ending today)
        const m7 = Array.from({ length: 7 }, (_, i) => {
          const dt = new Date(now.getTime() - (6 - i) * msDay);
          const dayKey = dt.toDateString();
          return {
            label: dayNames[dt.getDay()],
            value: dates.filter((d) => new Date(d.createdAt).toDateString() === dayKey).length,
          };
        });

        return { "12m": m12, "30d": m30, "7d": m7 };
      };

      const trends = {
        tasks: buildSeries(allTaskDates),
        operatives: buildSeries(allAgentDates),
      };

      // 8. Recent Activity Stream from latest tasks
      const latestTasks = await db
        .select()
        .from(tasks)
        .orderBy(desc(tasks.createdAt))
        .limit(8);

      const recentActivityStream = latestTasks.map((t) => {
        const dual = resolveTaskDualPricing(t);
        return {
          id: t.id,
          time: new Date(t.createdAt).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
          desc: `${t.title}`,
          status: t.status,
          moduleType: t.moduleType,
          clientPriceNgn: dual.clientPriceNgn,
          agentPayoutNgn: dual.agentPayoutNgn,
        };
      });

      const analytics: AdminAnalyticsData & {
        trends: typeof trends;
        totalUsersCount: number;
        totalAgentsCount: number;
        tasksInProgressCount: number;
        completedTasksCount: number;
      } = {
        totalGmvNgn: totalClientRevenueNgn,
        totalClientRevenueNgn,
        totalAgentPayoutsNgn,
        netPlatformMarginNgn,
        activeGroundTasks,
        totalUsersCount,
        totalAgentsCount,
        tasksInProgressCount,
        completedTasksCount,
        verifiedAgentsCount,
        onlineAgentsCount,
        pendingQaAudits,
        pendingQuotesCount,
        pendingChatsCount,
        pendingKycCount,
        activeDisputesCount,
        moduleUtilization,
        recentActivityStream,
        trends,
      };

      return NextResponse.json<ApiResponse<AdminAnalyticsData>>({
        success: true,
        data: analytics,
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
