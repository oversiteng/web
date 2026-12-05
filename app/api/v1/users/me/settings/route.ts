import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse } from "@/lib/types/api";
import { getRedisClient } from "@/lib/cache/redis";
import { getDbReady } from "@/lib/db/client";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";

export interface UserSettings {
  notifications: {
    push: boolean;
    email: boolean;
    sms: boolean;
  };
  language: string;
  theme: "light" | "dark" | "system";
  twoFactorEnabled: boolean;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  notifications: {
    push: true,
    email: true,
    sms: false,
  },
  language: "en",
  theme: "system",
  twoFactorEnabled: false,
};

function mergeUserSettings(raw?: Partial<UserSettings> | null): UserSettings {
  return {
    notifications: {
      push:
        typeof raw?.notifications?.push === "boolean"
          ? raw.notifications.push
          : DEFAULT_USER_SETTINGS.notifications.push,
      email:
        typeof raw?.notifications?.email === "boolean"
          ? raw.notifications.email
          : DEFAULT_USER_SETTINGS.notifications.email,
      sms:
        typeof raw?.notifications?.sms === "boolean"
          ? raw.notifications.sms
          : DEFAULT_USER_SETTINGS.notifications.sms,
    },
    language:
      typeof raw?.language === "string" && raw.language.trim()
        ? raw.language
        : DEFAULT_USER_SETTINGS.language,
    theme:
      raw?.theme === "light" || raw?.theme === "dark" || raw?.theme === "system"
        ? raw.theme
        : DEFAULT_USER_SETTINGS.theme,
    twoFactorEnabled: Boolean(raw?.twoFactorEnabled),
  };
}

async function getPersistedSettings(userId: string): Promise<{
  settings: UserSettings;
  existingDocs: Record<string, any>;
}> {
  const db = await getDbReady();
  const [row] = await db
    .select({
      twoFactorEnabled: users.twoFactorEnabled,
      accreditationDocuments: users.accreditationDocuments,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const existingDocs =
    row?.accreditationDocuments && typeof row.accreditationDocuments === "object"
      ? { ...(row.accreditationDocuments as Record<string, any>) }
      : {};

  // Primary source of truth: PostgreSQL users.accreditationDocuments.userSettings
  if (existingDocs.userSettings && typeof existingDocs.userSettings === "object") {
    const merged = mergeUserSettings({
      ...existingDocs.userSettings,
      twoFactorEnabled: Boolean(row?.twoFactorEnabled),
    });
    return { settings: merged, existingDocs };
  }

  // Fallback to legacy Redis key if present (one-time migration path)
  const redis = getRedisClient();
  if (redis) {
    try {
      const raw = await redis.get(`user_settings:${userId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          settings: mergeUserSettings({
            ...parsed,
            twoFactorEnabled: Boolean(row?.twoFactorEnabled),
          }),
          existingDocs,
        };
      }
    } catch {
      // Ignore Redis errors
    }
  }

  return {
    settings: mergeUserSettings({
      twoFactorEnabled: Boolean(row?.twoFactorEnabled),
    }),
    existingDocs,
  };
}

export const GET = withAuth(async (_req: NextRequest, { user }) => {
  try {
    const { settings } = await getPersistedSettings(user.sub);

    return NextResponse.json<ApiResponse<UserSettings>>({
      success: true,
      data: settings,
      message: "User settings retrieved successfully",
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
});

export const PATCH = withAuth(async (req: NextRequest, { user }) => {
  try {
    const body = await req.json();
    const { settings: current, existingDocs } = await getPersistedSettings(user.sub);

    const updated: UserSettings = mergeUserSettings({
      ...current,
      notifications: {
        ...current.notifications,
        ...(body.notifications || {}),
      },
      language: body.language !== undefined ? String(body.language) : current.language,
      theme: body.theme !== undefined ? body.theme : current.theme,
      twoFactorEnabled:
        body.twoFactorEnabled !== undefined
          ? Boolean(body.twoFactorEnabled)
          : current.twoFactorEnabled,
    });

    // Persist durably in PostgreSQL (and refresh Redis cache)
    const db = await getDbReady();
    await db
      .update(users)
      .set({
        accreditationDocuments: {
          ...existingDocs,
          userSettings: {
            notifications: updated.notifications,
            language: updated.language,
            theme: updated.theme,
          },
        },
        ...(body.twoFactorEnabled !== undefined
          ? { twoFactorEnabled: updated.twoFactorEnabled }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.sub));

    const redis = getRedisClient();
    if (redis) {
      try {
        await redis.set(`user_settings:${user.sub}`, JSON.stringify(updated));
      } catch {
        // Non-blocking cache update
      }
    }

    return NextResponse.json<ApiResponse<UserSettings>>({
      success: true,
      data: updated,
      message: "User settings updated successfully",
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
});
