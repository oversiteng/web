import { getDbReady } from "@/lib/db/client";
import { notifications, users } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { realtimeBridge } from "@/lib/realtime/websocketHandlers";
import { sendEmailAsync } from "@/lib/services/mailService";

export type NotificationCategory =
  | "TASK_UPDATE"
  | "PAYMENT"
  | "CHAT"
  | "SYSTEM"
  | "ALERT";

export interface NotifyUserInput {
  userId: string;
  type: NotificationCategory;
  title: string;
  body: string;
  taskId?: string | null;
  metadata?: Record<string, unknown> | null;
  /** When true, dispatches an async branded email via AWS SES */
  sendEmail?: boolean;
  emailSubject?: string;
  emailTemplate?: string;
  emailBadgeText?: string;
  /** Relative path like /dashboard/tasks/123 or full URL */
  actionPath?: string;
  ctaLabel?: string;
  /** Optional pre-fetched recipient info to avoid extra DB lookup */
  recipientEmail?: string | null;
  recipientName?: string | null;
  /** When true, bypasses user notification opt-outs (reserved for mandatory security/compliance alerts) */
  forceDelivery?: boolean;
}

function resolveActionUrl(actionPath?: string): string | undefined {
  if (!actionPath) return undefined;
  if (actionPath.startsWith("http://") || actionPath.startsWith("https://")) {
    return actionPath;
  }
  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL || "https://oversite.ng"
  ).replace(/\/$/, "");
  return `${baseUrl}${actionPath.startsWith("/") ? actionPath : `/${actionPath}`}`;
}

/**
 * Centralized Notification Dispatcher:
 * 1. Persists the notification to Postgres `notifications` table.
 * 2. Publishes immediately to `notifications:user:${userId}` SSE channel for live bell updates.
 * 3. Optionally dispatches a formal branded email via `sendEmailAsync`.
 * Safe by design: never throws into the calling API route.
 */
export async function notifyUser(input: NotifyUserInput): Promise<void> {
  try {
    if (!input.userId) return;
    const db = await getDbReady();

    // Load recipient info & persisted notification preferences from PostgreSQL
    let toEmail = input.recipientEmail || null;
    let toName = input.recipientName || null;
    let allowPush = true;
    let allowEmail = true;

    const [userRow] = await db
      .select({
        email: users.email,
        name: users.name,
        accreditationDocuments: users.accreditationDocuments,
      })
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1);

    if (userRow) {
      toEmail = toEmail || userRow.email;
      toName = toName || userRow.name || userRow.email.split("@")[0];
      const docs =
        userRow.accreditationDocuments && typeof userRow.accreditationDocuments === "object"
          ? (userRow.accreditationDocuments as Record<string, any>)
          : null;
      const notifPrefs = docs?.userSettings?.notifications;
      if (notifPrefs && typeof notifPrefs === "object") {
        if (typeof notifPrefs.push === "boolean") allowPush = notifPrefs.push;
        if (typeof notifPrefs.email === "boolean") allowEmail = notifPrefs.email;
      }
    }

    const shouldSendInApp = Boolean(input.forceDelivery) || allowPush;
    const shouldSendEmail = Boolean(input.sendEmail) && (Boolean(input.forceDelivery) || allowEmail);

    const meta = {
      ...(input.metadata || {}),
      ...(input.actionPath ? { actionPath: input.actionPath } : {}),
    };

    if (shouldSendInApp) {
      const [created] = await db
        .insert(notifications)
        .values({
          userId: input.userId,
          type: input.type,
          title: input.title.slice(0, 255),
          body: input.body,
          taskId: input.taskId || null,
          metadata: Object.keys(meta).length > 0 ? meta : null,
        })
        .returning();

      // Push live to connected SSE clients (web & mobile)
      if (created) {
        realtimeBridge
          .publish({
            channel: `notifications:user:${input.userId}`,
            event: "notification",
            payload: {
              id: created.id,
              userId: created.userId,
              type: created.type,
              title: created.title,
              body: created.body,
              isRead: created.isRead,
              taskId: created.taskId,
              metadata: created.metadata,
              createdAt: created.createdAt.toISOString(),
            },
          })
          .catch((err) =>
            console.error("[notifyUser] SSE publish error:", err)
          );
      }
    }

    // Optionally dispatch formal email (respecting user's email toggle)
    if (shouldSendEmail && toEmail) {
      await sendEmailAsync({
        to: toEmail,
        subject: input.emailSubject || input.title,
        template: input.emailTemplate || "TASK_NOTIFICATION",
        payload: {
          recipientName: toName || "Valued Customer",
          title: input.title,
          message: input.body,
          badgeText: input.emailBadgeText || "Task Update",
          actionLink: resolveActionUrl(input.actionPath),
          ctaLabel: input.ctaLabel || "Open in Oversite",
        },
      });
    }
  } catch (error) {
    console.error("[notifyUser] Failed to dispatch notification:", error);
  }
}

export interface NotifyAdminsInput
  extends Omit<NotifyUserInput, "userId" | "recipientEmail" | "recipientName"> {
  excludeUserId?: string;
}

/**
 * Broadcasts an operational alert to all active ADMIN & SUPER_ADMIN accounts.
 */
export async function notifyAdmins(input: NotifyAdminsInput): Promise<void> {
  try {
    const db = await getDbReady();
    const adminRows = await db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(
        and(
          inArray(users.role, ["ADMIN", "SUPER_ADMIN"]),
          eq(users.isActive, true)
        )
      );

    await Promise.all(
      adminRows
        .filter((a) => a.id !== input.excludeUserId)
        .map((admin) =>
          notifyUser({
            ...input,
            userId: admin.id,
            recipientEmail: admin.email,
            recipientName: admin.name,
          })
        )
    );
  } catch (error) {
    console.error("[notifyAdmins] Failed to notify admins:", error);
  }
}
