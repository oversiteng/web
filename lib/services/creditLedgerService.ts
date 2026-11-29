import { getDbReady } from "@/lib/db/client";
import { userSubscriptions, creditLedger } from "@/db/schema";
import { eq, desc } from "drizzle-orm";

export const TIER_MONTHLY_CREDITS: Record<string, number> = {
  FREE: 0,
  BASIC: 15,
  PRO: 50,
  ENTERPRISE: 150,
};

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * Fetches or initializes a user's subscription & dual-pool credit wallet.
 * Automatically enforces the NON-ROLLOVER rule when currentPeriodEnd has passed:
 * unused monthly credits expire (MONTHLY_EXPIRY), and active paid tiers receive
 * their fresh monthly grant (SUBSCRIPTION_GRANT). Top-up credits NEVER expire.
 */
export async function getOrCreateCreditWallet(userId: string) {
  const db = await getDbReady();
  const now = new Date();

  let [sub] = await db
    .select()
    .from(userSubscriptions)
    .where(eq(userSubscriptions.userId, userId))
    .limit(1);

  if (!sub) {
    const [created] = await db
      .insert(userSubscriptions)
      .values({
        userId,
        tier: "FREE",
        status: "ACTIVE",
        monthlyCreditsAllowance: 0,
        monthlyCreditsRemaining: 0,
        topUpCreditsBalance: 0,
        currentPeriodStart: now,
        currentPeriodEnd: addDays(now, 30),
        autoRenew: true,
      })
      .returning();
    sub = created;
  } else if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) < now) {
    // Billing cycle rolled over -> expire unused monthly credits (non-rollover)
    if (sub.monthlyCreditsRemaining > 0) {
      await db.insert(creditLedger).values({
        userId,
        pool: "MONTHLY",
        entryType: "MONTHLY_EXPIRY",
        delta: -sub.monthlyCreditsRemaining,
        balanceAfter: 0,
        note: `Expired ${sub.monthlyCreditsRemaining} unused monthly credits (non-rollover cycle reset).`,
      });
    }

    const nextGrant =
      sub.status === "ACTIVE" && sub.autoRenew ? sub.monthlyCreditsAllowance : 0;

    const [updated] = await db
      .update(userSubscriptions)
      .set({
        monthlyCreditsRemaining: nextGrant,
        currentPeriodStart: now,
        currentPeriodEnd: addDays(now, 30),
        updatedAt: now,
      })
      .where(eq(userSubscriptions.id, sub.id))
      .returning();
    sub = updated;

    if (nextGrant > 0) {
      await db.insert(creditLedger).values({
        userId,
        pool: "MONTHLY",
        entryType: "SUBSCRIPTION_GRANT",
        delta: nextGrant,
        balanceAfter: nextGrant,
        note: `Monthly ${sub.tier} subscription credit grant (${nextGrant} credits, non-rollover).`,
      });
    }
  }

  const recentLedger = await db
    .select()
    .from(creditLedger)
    .where(eq(creditLedger.userId, userId))
    .orderBy(desc(creditLedger.createdAt))
    .limit(50);

  return {
    id: sub.id,
    userId: sub.userId,
    tier: sub.tier,
    status: sub.status,
    monthlyCreditsAllowance: sub.monthlyCreditsAllowance,
    monthlyCreditsRemaining: sub.monthlyCreditsRemaining,
    topUpCreditsBalance: sub.topUpCreditsBalance,
    totalAvailableCredits: sub.monthlyCreditsRemaining + sub.topUpCreditsBalance,
    currentPeriodStart: sub.currentPeriodStart.toISOString(),
    currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
    autoRenew: sub.autoRenew,
    recentLedger: recentLedger.map((l) => ({
      ...l,
      createdAt: l.createdAt.toISOString(),
    })),
  };
}

/**
 * Spends credits for a task:
 * 1. Consumes monthly non-rollover credits FIRST.
 * 2. Consumes top-up credits ONLY for any remainder.
 */
export async function spendCredits(params: {
  userId: string;
  amount: number;
  taskId?: string | null;
  note?: string;
}) {
  const { userId, amount, taskId, note } = params;
  if (amount <= 0) return { success: true, spentMonthly: 0, spentTopUp: 0 };

  const wallet = await getOrCreateCreditWallet(userId);
  if (wallet.totalAvailableCredits < amount) {
    return {
      success: false,
      error: `Insufficient credits. Need ${amount}, available ${wallet.totalAvailableCredits} (${wallet.monthlyCreditsRemaining} monthly + ${wallet.topUpCreditsBalance} top-up).`,
    };
  }

  const db = await getDbReady();
  const spentMonthly = Math.min(wallet.monthlyCreditsRemaining, amount);
  const spentTopUp = amount - spentMonthly;
  const nextMonthly = wallet.monthlyCreditsRemaining - spentMonthly;
  const nextTopUp = wallet.topUpCreditsBalance - spentTopUp;

  await db
    .update(userSubscriptions)
    .set({
      monthlyCreditsRemaining: nextMonthly,
      topUpCreditsBalance: nextTopUp,
      updatedAt: new Date(),
    })
    .where(eq(userSubscriptions.id, wallet.id));

  if (spentMonthly > 0) {
    await db.insert(creditLedger).values({
      userId,
      pool: "MONTHLY",
      entryType: "TASK_SPEND",
      delta: -spentMonthly,
      balanceAfter: nextMonthly,
      taskId: taskId || null,
      note: note || `Spent ${spentMonthly} monthly credit(s) on task.`,
    });
  }

  if (spentTopUp > 0) {
    await db.insert(creditLedger).values({
      userId,
      pool: "TOP_UP",
      entryType: "TASK_SPEND",
      delta: -spentTopUp,
      balanceAfter: nextTopUp,
      taskId: taskId || null,
      note: note || `Spent ${spentTopUp} top-up credit(s) on task.`,
    });
  }

  return {
    success: true,
    spentMonthly,
    spentTopUp,
    monthlyCreditsRemaining: nextMonthly,
    topUpCreditsBalance: nextTopUp,
    totalAvailableCredits: nextMonthly + nextTopUp,
  };
}

/**
 * Credits acquired top-up credits (never expire).
 */
export async function topUpCredits(params: {
  userId: string;
  amount: number;
  reference?: string;
  note?: string;
  entryType?: "TOP_UP_PURCHASE" | "TASK_REFUND" | "ADMIN_ADJUSTMENT";
  taskId?: string | null;
}) {
  const { userId, amount, reference, note, entryType = "TOP_UP_PURCHASE", taskId } = params;
  const wallet = await getOrCreateCreditWallet(userId);
  const db = await getDbReady();
  const nextTopUp = wallet.topUpCreditsBalance + amount;

  await db
    .update(userSubscriptions)
    .set({
      topUpCreditsBalance: nextTopUp,
      updatedAt: new Date(),
    })
    .where(eq(userSubscriptions.id, wallet.id));

  await db.insert(creditLedger).values({
    userId,
    pool: "TOP_UP",
    entryType,
    delta: amount,
    balanceAfter: nextTopUp,
    taskId: taskId || null,
    reference: reference || null,
    note: note || `Credited ${amount} top-up credit(s).`,
  });

  return {
    topUpCreditsBalance: nextTopUp,
    monthlyCreditsRemaining: wallet.monthlyCreditsRemaining,
    totalAvailableCredits: wallet.monthlyCreditsRemaining + nextTopUp,
  };
}

/**
 * Activates or upgrades a user's subscription tier and grants fresh monthly non-rollover credits.
 */
export async function activateSubscription(params: {
  userId: string;
  tier: "FREE" | "BASIC" | "PRO" | "ENTERPRISE";
  monthlyCreditsOverride?: number;
}) {
  const { userId, tier, monthlyCreditsOverride } = params;
  const wallet = await getOrCreateCreditWallet(userId);
  const db = await getDbReady();
  const now = new Date();
  const allowance =
    monthlyCreditsOverride !== undefined
      ? monthlyCreditsOverride
      : (TIER_MONTHLY_CREDITS[tier] ?? 0);

  if (wallet.monthlyCreditsRemaining > 0) {
    await db.insert(creditLedger).values({
      userId,
      pool: "MONTHLY",
      entryType: "MONTHLY_EXPIRY",
      delta: -wallet.monthlyCreditsRemaining,
      balanceAfter: 0,
      note: `Reset previous ${wallet.tier} monthly balance on plan switch to ${tier}.`,
    });
  }

  await db
    .update(userSubscriptions)
    .set({
      tier,
      status: "ACTIVE",
      monthlyCreditsAllowance: allowance,
      monthlyCreditsRemaining: allowance,
      currentPeriodStart: now,
      currentPeriodEnd: addDays(now, 30),
      updatedAt: now,
    })
    .where(eq(userSubscriptions.id, wallet.id));

  if (allowance > 0) {
    await db.insert(creditLedger).values({
      userId,
      pool: "MONTHLY",
      entryType: "SUBSCRIPTION_GRANT",
      delta: allowance,
      balanceAfter: allowance,
      note: `Activated ${tier} plan — granted ${allowance} monthly credits (non-rollover).`,
    });
  }

  return getOrCreateCreditWallet(userId);
}
