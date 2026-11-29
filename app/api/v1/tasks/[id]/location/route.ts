import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { getDbReady } from "@/lib/db/client";
import { tasks } from "@/db/schema";
import { eq } from "drizzle-orm";

function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// POST /api/v1/tasks/:id/location — Broadcast live operative GPS location while working on a task
export const POST = withAuth<{ id: string }>(
  async (req: NextRequest, { user, params }) => {
    try {
      const { id: taskId } = await params;
      const body = await req.json();
      const numLat = Number(body.latitude);
      const numLng = Number(body.longitude);
      const accuracy = body.accuracy !== undefined ? Number(body.accuracy) : null;

      if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Valid numeric latitude and longitude are required.",
            },
          },
          { status: 400 }
        );
      }

      const db = await getDbReady();
      const [task] = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .limit(1);

      if (!task) {
        return NextResponse.json(
          { success: false, error: { code: "NOT_FOUND", message: "Task not found." } },
          { status: 404 }
        );
      }

      const isAdmin = ["ADMIN", "SUPER_ADMIN"].includes(user.role);
      if (!isAdmin && task.agentId !== user.sub) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "FORBIDDEN",
              message: "Only the assigned operative can broadcast live location for this task.",
            },
          },
          { status: 403 }
        );
      }

      let distanceMeters: number | null = null;
      if (task.locationLat && task.locationLng) {
        const targetLat = parseFloat(task.locationLat);
        const targetLng = parseFloat(task.locationLng);
        if (Number.isFinite(targetLat) && Number.isFinite(targetLng)) {
          distanceMeters = Math.round(
            haversineDistanceMeters(numLat, numLng, targetLat, targetLng)
          );
        }
      }

      const existingFormData =
        task.formData && typeof task.formData === "object"
          ? (task.formData as Record<string, any>)
          : {};

      const prevHistory: Array<{ lat: number; lng: number; ts: string }> = Array.isArray(
        existingFormData.liveLocation?.routeHistory
      )
        ? existingFormData.liveLocation.routeHistory
        : [];

      const nowIso = new Date().toISOString();
      const distanceKm =
        distanceMeters !== null ? Number((distanceMeters / 1000).toFixed(2)) : null;
      const etaMinutes =
        distanceKm !== null ? Math.max(1, Math.round((distanceKm / 25) * 60)) : null;

      const routeHistory = [
        ...prevHistory.slice(-49),
        { lat: numLat, lng: numLng, ts: nowIso },
      ];

      const liveLocation = {
        active: true,
        latitude: numLat,
        longitude: numLng,
        accuracy: Number.isFinite(accuracy) ? Math.round(accuracy!) : null,
        distanceMeters,
        distanceKm,
        etaMinutes,
        routeHistory,
        updatedAt: nowIso,
      };

      const nextStatus =
        distanceMeters !== null &&
        distanceMeters <= 500 &&
        ["MATCHED", "ACCEPTED", "AGENT_EN_ROUTE"].includes(task.status)
          ? "AGENT_ON_SITE"
          : ["MATCHED", "ACCEPTED"].includes(task.status)
            ? "IN_PROGRESS"
            : task.status;

      await db
        .update(tasks)
        .set({
          status: nextStatus as any,
          formData: {
            ...existingFormData,
            liveLocation,
          },
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, taskId));

      return NextResponse.json({
        success: true,
        data: { liveLocation, distanceMeters },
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

// DELETE /api/v1/tasks/:id/location — Stop live operative location sharing
export const DELETE = withAuth<{ id: string }>(
  async (_req: NextRequest, { user, params }) => {
    try {
      const { id: taskId } = await params;
      const db = await getDbReady();
      const [task] = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .limit(1);

      if (!task) {
        return NextResponse.json(
          { success: false, error: { code: "NOT_FOUND", message: "Task not found." } },
          { status: 404 }
        );
      }

      const isAdmin = ["ADMIN", "SUPER_ADMIN"].includes(user.role);
      if (!isAdmin && task.agentId !== user.sub) {
        return NextResponse.json(
          { success: false, error: { code: "FORBIDDEN", message: "Forbidden." } },
          { status: 403 }
        );
      }

      const existingFormData =
        task.formData && typeof task.formData === "object"
          ? (task.formData as Record<string, any>)
          : {};

      const prevLoc = existingFormData.liveLocation || {};

      await db
        .update(tasks)
        .set({
          formData: {
            ...existingFormData,
            liveLocation: {
              ...prevLoc,
              active: false,
              updatedAt: new Date().toISOString(),
            },
          },
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, taskId));

      return NextResponse.json({
        success: true,
        data: { active: false },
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
