import { NextRequest, NextResponse } from "next/server";
import { getDbReady } from "@/lib/db/client";
import { adsCampaigns } from "@/db/schema";
import { eq, sql } from "drizzle-orm";

export const runtime = "nodejs";

/**
 * POST /api/v1/ads/:id/track
 * Records an impression or click event for an ad campaign.
 * Body: { event: "IMPRESSION" | "CLICK" }
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      return NextResponse.json(
        { success: false, error: { code: "VALIDATION_ERROR", message: "Invalid campaign ID" } },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const event = String(body.event || "").toUpperCase();

    if (event !== "IMPRESSION" && event !== "CLICK") {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "event must be 'IMPRESSION' or 'CLICK'",
          },
        },
        { status: 400 }
      );
    }

    const db = await getDbReady();
    if (event === "IMPRESSION") {
      await db
        .update(adsCampaigns)
        .set({
          impressionsCount: sql`${adsCampaigns.impressionsCount} + 1`,
        })
        .where(eq(adsCampaigns.id, id));
    } else {
      await db
        .update(adsCampaigns)
        .set({
          clicksCount: sql`${adsCampaigns.clicksCount} + 1`,
        })
        .where(eq(adsCampaigns.id, id));
    }

    return NextResponse.json({
      success: true,
      data: { id, event },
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
