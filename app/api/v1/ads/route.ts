import { NextRequest, NextResponse } from "next/server";
import { getDbReady } from "@/lib/db/client";
import { adsCampaigns } from "@/db/schema";
import { eq, and, inArray, desc } from "drizzle-orm";

export const runtime = "nodejs";

/**
 * GET /api/v1/ads?audience=USER|AGENT&placement=DASHBOARD_HERO
 * Public/authenticated endpoint returning active, in-schedule ad campaigns
 * for Web & Mobile dashboards.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const audienceParam = (searchParams.get("audience") || "ALL").toUpperCase();
    const placementParam = (searchParams.get("placement") || "DASHBOARD_HERO").toUpperCase();
    const limitParam = Math.min(20, Math.max(1, Number(searchParams.get("limit") || 10)));

    const allowedAudiences =
      audienceParam === "USER"
        ? ["ALL", "USER"]
        : audienceParam === "AGENT"
          ? ["ALL", "AGENT"]
          : ["ALL", "USER", "AGENT"];

    const db = await getDbReady();
    const now = new Date();

    const rows = await db
      .select()
      .from(adsCampaigns)
      .where(
        and(
          eq(adsCampaigns.status, "ACTIVE"),
          inArray(adsCampaigns.audience, allowedAudiences),
          eq(adsCampaigns.placement, placementParam)
        )
      )
      .orderBy(desc(adsCampaigns.priority), desc(adsCampaigns.createdAt))
      .limit(limitParam);

    const activeInSchedule = rows
      .filter((ad) => {
        if (ad.startsAt && new Date(ad.startsAt).getTime() > now.getTime()) return false;
        if (ad.endsAt && new Date(ad.endsAt).getTime() < now.getTime()) return false;
        return true;
      })
      .map((ad) => ({
        id: ad.id,
        title: ad.title,
        subtitle: ad.subtitle,
        badgeText: ad.badgeText || "Sponsored",
        sponsorName: ad.sponsorName,
        imageUrl: ad.imageUrl,
        ctaLabel: ad.ctaLabel || "Learn More",
        ctaUrl: ad.ctaUrl,
        audience: ad.audience,
        placement: ad.placement,
        priority: ad.priority,
      }));

    return NextResponse.json({
      success: true,
      data: activeInSchedule,
    });
  } catch (error) {
    console.error("GET /api/v1/ads error:", error);
    return NextResponse.json(
      {
        success: false,
        error: { code: "INTERNAL_ERROR", message: (error as Error).message },
      },
      { status: 500 }
    );
  }
}
