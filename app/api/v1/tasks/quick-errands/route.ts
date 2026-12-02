import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse } from "@/lib/types/api";
import { Task, TaskModule, TaskStatus } from "@/lib/types/task";
import { getDb } from "@/lib/db/client";
import { tasks } from "@/db/schema";
import { getErrandTitle } from "@/app/(user)/errands/errands-data";

const db = getDb();

export const POST = withAuth(async (req: NextRequest, { user }) => {
  try {
    const body = await req.json();
    const {
      title: customTitle,
      categoryId,
      location,
      deliveryAddress,
      timeWindow,
      instructions,
      priceNgn,
      propertyId,
      asDraft,
      requestedHours,
      requestedDeliveryDate,
    } = body;

    if (!location && !instructions) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Location and instructions are required for quick errands",
          },
        },
        { status: 400 }
      );
    }

    const title =
      typeof customTitle === "string" && customTitle.trim().length > 0
        ? customTitle.trim()
        : getErrandTitle(categoryId);

    // asDraft=true → create as DRAFT (payment not yet confirmed)
    // asDraft=false/undefined → create as PENDING (legacy / admin-waived payment)
    const taskStatus: "DRAFT" | "PENDING" = asDraft ? "DRAFT" : "PENDING";

    const now = new Date();
    let promisedHours =
      typeof requestedHours === "number" && Number.isFinite(requestedHours) && requestedHours >= 6
        ? Math.round(requestedHours)
        : 24;
    let promisedDeliveryDate = new Date(now.getTime() + promisedHours * 60 * 60 * 1000);
    if (requestedDeliveryDate && typeof requestedDeliveryDate === "string") {
      const parsed = new Date(requestedDeliveryDate);
      if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > now.getTime()) {
        promisedDeliveryDate = parsed;
        promisedHours = Math.max(
          6,
          Math.round((parsed.getTime() - now.getTime()) / (60 * 60 * 1000))
        );
      }
    }

    const [newTask] = await db
      .insert(tasks)
      .values({
        userId: user.sub,
        propertyId: propertyId || null,
        moduleType: "QUICK_ERRANDS",
        status: taskStatus,
        priority: "normal",
        title,
        description: instructions || null,
        locationAddress: typeof location === "string" ? location : (location?.address || null),
        locationLat: location?.latitude ? String(location.latitude) : null,
        locationLng: location?.longitude ? String(location.longitude) : null,
        clientPromisedHours: promisedHours,
        clientPromisedDeliveryDate: promisedDeliveryDate,
        formData: {
          categoryId,
          timeWindow,
          instructions,
          deliveryAddress: deliveryAddress || null,
        },
        priceNgn: priceNgn || 15000,
      })
      .returning();

    const createdTask: Task = {
      ...newTask,
      moduleType: newTask.moduleType as TaskModule,
      status: newTask.status as TaskStatus,
      priority: newTask.priority ?? "normal",
      formData: (newTask.formData as Record<string, unknown>) ?? null,
      locationLat: newTask.locationLat ? parseFloat(newTask.locationLat) : undefined,
      locationLng: newTask.locationLng ? parseFloat(newTask.locationLng) : undefined,
      priceNgn: newTask.priceNgn ? parseFloat(newTask.priceNgn) : undefined,
      scheduledAt: newTask.scheduledAt ? newTask.scheduledAt.toISOString() : null,
      completedAt: newTask.completedAt ? newTask.completedAt.toISOString() : null,
      createdAt: newTask.createdAt.toISOString(),
      updatedAt: newTask.updatedAt ? newTask.updatedAt.toISOString() : undefined,
    };

    return NextResponse.json<ApiResponse<Task>>(
      {
        success: true,
        data: createdTask,
      },
      { status: 201 }
    );
  } catch (error: any) {
    const fullErrorStr = `${error?.message || ""} ${error?.cause?.message || ""} ${error?.cause?.detail || ""}`;
    const errCode = error?.code || error?.cause?.code;

    if (errCode === "23503" || fullErrorStr.includes("foreign key constraint") || fullErrorStr.includes("tasks_user_id_users_id_fk")) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "UNAUTHORIZED",
            message: "User account associated with this session no longer exists in database. Please re-authenticate.",
          },
        },
        { status: 401 }
      );
    }
    return NextResponse.json(
      {
        success: false,
        error: { code: "INTERNAL_ERROR", message: error?.message || String(error) },
      },
      { status: 500 }
    );
  }
});
