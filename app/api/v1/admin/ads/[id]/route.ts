import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { getDbReady } from "@/lib/db/client";
import { adsCampaigns } from "@/db/schema";
import { eq } from "drizzle-orm";

export const runtime = "nodejs";

const VALID_AUDIENCES = new Set(["ALL", "USER", "AGENT"]);
const VALID_PLACEMENTS = new Set(["DASHBOARD_HERO", "DASHBOARD_INLINE", "TASKS_BANNER"]);
const VALID_STATUSES = new Set(["DRAFT", "ACTIVE", "PAUSED", "EXPIRED"]);

export const PATCH = withAuth<{ id: string }>(
  async (req: NextRequest, { params }) => {
    try {
      const { id } = await params;
      const body = await req.json();

      const updateValues: Record<string, any> = { updatedAt: new Date() };
      if (body.title !== undefined) updateValues.title = String(body.title).trim();
      if (body.subtitle !== undefined)
        updateValues.subtitle = body.subtitle ? String(body.subtitle).trim() : null;
      if (body.badgeText !== undefined)
        updateValues.badgeText = body.badgeText ? String(body.badgeText).trim() : "Sponsored";
      if (body.sponsorName !== undefined)
        updateValues.sponsorName = body.sponsorName ? String(body.sponsorName).trim() : null;
      if (body.imageUrl !== undefined) updateValues.imageUrl = String(body.imageUrl).trim();
      if (body.ctaLabel !== undefined)
        updateValues.ctaLabel = body.ctaLabel ? String(body.ctaLabel).trim() : "Learn More";
      if (body.ctaUrl !== undefined)
        updateValues.ctaUrl = body.ctaUrl ? String(body.ctaUrl).trim() : null;
      if (body.audience !== undefined) {
        const a = String(body.audience).toUpperCase();
        if (VALID_AUDIENCES.has(a)) updateValues.audience = a;
      }
      if (body.placement !== undefined) {
        const p = String(body.placement).toUpperCase();
        if (VALID_PLACEMENTS.has(p)) updateValues.placement = p;
      }
      if (body.status !== undefined) {
        const s = String(body.status).toUpperCase();
        if (VALID_STATUSES.has(s)) updateValues.status = s;
      }
      if (body.priority !== undefined && Number.isFinite(Number(body.priority))) {
        updateValues.priority = Number(body.priority);
      }
      if (body.startsAt !== undefined) {
        const d = body.startsAt ? new Date(body.startsAt) : null;
        updateValues.startsAt = d && !Number.isNaN(d.getTime()) ? d : null;
      }
      if (body.endsAt !== undefined) {
        const d = body.endsAt ? new Date(body.endsAt) : null;
        updateValues.endsAt = d && !Number.isNaN(d.getTime()) ? d : null;
      }

      const db = await getDbReady();
      const [updated] = await db
        .update(adsCampaigns)
        .set(updateValues)
        .where(eq(adsCampaigns.id, id))
        .returning();

      if (!updated) {
        return NextResponse.json(
          { success: false, error: { code: "NOT_FOUND", message: "Campaign not found." } },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        data: {
          ...updated,
          startsAt: updated.startsAt ? updated.startsAt.toISOString() : null,
          endsAt: updated.endsAt ? updated.endsAt.toISOString() : null,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        },
        message: "Ad campaign updated successfully.",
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

export const DELETE = withAuth<{ id: string }>(
  async (_req: NextRequest, { params }) => {
    try {
      const { id } = await params;
      const db = await getDbReady();
      const [deleted] = await db
        .delete(adsCampaigns)
        .where(eq(adsCampaigns.id, id))
        .returning({ id: adsCampaigns.id });

      if (!deleted) {
        return NextResponse.json(
          { success: false, error: { code: "NOT_FOUND", message: "Campaign not found." } },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        data: { deleted: true, id: deleted.id },
        message: "Ad campaign deleted.",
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
