import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { getDbReady } from "@/lib/db/client";
import { adsCampaigns } from "@/db/schema";
import { desc } from "drizzle-orm";

export const runtime = "nodejs";

const VALID_AUDIENCES = new Set(["ALL", "USER", "AGENT"]);
const VALID_PLACEMENTS = new Set(["DASHBOARD_HERO", "DASHBOARD_INLINE", "TASKS_BANNER"]);
const VALID_STATUSES = new Set(["DRAFT", "ACTIVE", "PAUSED", "EXPIRED"]);

export const GET = withAuth(
  async (_req: NextRequest) => {
    try {
      const db = await getDbReady();
      const rows = await db
        .select()
        .from(adsCampaigns)
        .orderBy(desc(adsCampaigns.priority), desc(adsCampaigns.createdAt));

      const totalImpressions = rows.reduce((s, r) => s + Number(r.impressionsCount || 0), 0);
      const totalClicks = rows.reduce((s, r) => s + Number(r.clicksCount || 0), 0);
      const activeCount = rows.filter((r) => r.status === "ACTIVE").length;
      const avgCtrPct =
        totalImpressions > 0
          ? Number(((totalClicks / totalImpressions) * 100).toFixed(2))
          : 0;

      return NextResponse.json({
        success: true,
        data: {
          campaigns: rows.map((r) => ({
            ...r,
            ctrPct:
              r.impressionsCount > 0
                ? Number(((r.clicksCount / r.impressionsCount) * 100).toFixed(2))
                : 0,
            startsAt: r.startsAt ? r.startsAt.toISOString() : null,
            endsAt: r.endsAt ? r.endsAt.toISOString() : null,
            createdAt: r.createdAt.toISOString(),
            updatedAt: r.updatedAt.toISOString(),
          })),
          summary: {
            totalCampaigns: rows.length,
            activeCampaigns: activeCount,
            totalImpressions,
            totalClicks,
            avgCtrPct,
          },
        },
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

export const POST = withAuth(
  async (req: NextRequest, { user }) => {
    try {
      const body = await req.json();
      const title = String(body.title || "").trim();
      const imageUrl = String(body.imageUrl || "").trim();

      if (!title || !imageUrl) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Campaign title and banner image URL are required.",
            },
          },
          { status: 400 }
        );
      }

      const audience = String(body.audience || "ALL").toUpperCase();
      const placement = String(body.placement || "DASHBOARD_HERO").toUpperCase();
      const status = String(body.status || "ACTIVE").toUpperCase();

      const startsAt = body.startsAt ? new Date(body.startsAt) : null;
      const endsAt = body.endsAt ? new Date(body.endsAt) : null;

      const db = await getDbReady();
      const [created] = await db
        .insert(adsCampaigns)
        .values({
          title,
          subtitle: body.subtitle ? String(body.subtitle).trim() : null,
          badgeText: body.badgeText ? String(body.badgeText).trim() : "Sponsored",
          sponsorName: body.sponsorName ? String(body.sponsorName).trim() : null,
          imageUrl,
          ctaLabel: body.ctaLabel ? String(body.ctaLabel).trim() : "Learn More",
          ctaUrl: body.ctaUrl ? String(body.ctaUrl).trim() : null,
          audience: VALID_AUDIENCES.has(audience) ? audience : "ALL",
          placement: VALID_PLACEMENTS.has(placement) ? placement : "DASHBOARD_HERO",
          status: VALID_STATUSES.has(status) ? status : "ACTIVE",
          priority: Number.isFinite(Number(body.priority)) ? Number(body.priority) : 10,
          startsAt: startsAt && !Number.isNaN(startsAt.getTime()) ? startsAt : null,
          endsAt: endsAt && !Number.isNaN(endsAt.getTime()) ? endsAt : null,
          createdBy: user.sub,
        })
        .returning();

      return NextResponse.json(
        {
          success: true,
          data: {
            ...created,
            startsAt: created.startsAt ? created.startsAt.toISOString() : null,
            endsAt: created.endsAt ? created.endsAt.toISOString() : null,
            createdAt: created.createdAt.toISOString(),
            updatedAt: created.updatedAt.toISOString(),
          },
          message: "Ad campaign created successfully.",
        },
        { status: 201 }
      );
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
