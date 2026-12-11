import { getDbReady } from "@/lib/db/client";
import { userSubscriptions, creditLedger } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import {
  getPlatformPricingConfig,
  computeDerivedPricing,
} from "@/lib/services/pricingConfigService";

export type SubscriptionTierKey = "FREE" | "BASIC" | "STANDARD" | "PREMIUM";

export function normalizeTierKey(raw?: string | null): SubscriptionTierKey {
  const upper = String(raw || "FREE").toUpperCase();
  if (upper === "BASIC") return "BASIC";
  if (upper === "STANDARD" || upper === "PRO") return "STANDARD";
  if (upper === "PREMIUM" || upper === "ENTERPRISE") return "PREMIUM";
  return "FREE";
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * Fetches or initializes a user's yearly subscription & dual-pool credit wallet.
 * Plan credits expire at the end of the 365-day annual cycle (non-rollover reset);
 * purchased Credit Packs expire 12 months from purchase (FIFO).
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
        currentPeriodEnd: addDays(now, 365),
        autoRenew: true,
      })
      .returning();
    sub = created;
  } else if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) < now) {
    // Annual billing cycle ended -> expire unused annual plan credits
    if (sub.monthlyCreditsRemaining > 0) {
      await db.insert(creditLedger).values({
        userId,
        pool: "MONTHLY",
        entryType: "MONTHLY_EXPIRY",
        delta: -sub.monthlyCreditsRemaining,
        balanceAfter: 0,
        note: `Expired ${sub.monthlyCreditsRemaining} unused annual plan credits at cycle end.`,
      });
    }

    const nextGrant =
      sub.status === "ACTIVE" && sub.autoRenew ? sub.monthlyCreditsAllowance : 0;

    const [updated] = await db
      .update(userSubscriptions)
      .set({
        monthlyCreditsRemaining: nextGrant,
        currentPeriodStart: now,
        currentPeriodEnd: addDays(now, 365),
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
        note: `Annual ${normalizeTierKey(sub.tier)} plan credit grant (${nextGrant} credits).`,
      });
    }
  }

  const recentLedger = await db
    .select()
    .from(creditLedger)
    .where(eq(creditLedger.userId, userId))
    .orderBy(desc(creditLedger.createdAt))
    .limit(50);

  const normalizedTier = normalizeTierKey(sub.tier);

  return {
    id: sub.id,
    userId: sub.userId,
    tier: normalizedTier,
    status: sub.status,
    // Keep field names backward-compatible while exposing annual semantics
    monthlyCreditsAllowance: sub.monthlyCreditsAllowance,
    monthlyCreditsRemaining: sub.monthlyCreditsRemaining,
    annualCreditsAllowance: sub.monthlyCreditsAllowance,
    annualCreditsRemaining: sub.monthlyCreditsRemaining,
    topUpCreditsBalance: sub.topUpCreditsBalance,
    totalAvailableCredits: sub.monthlyCreditsRemaining + sub.topUpCreditsBalance,
    currentPeriodStart: sub.currentPeriodStart.toISOString(),
    currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
    billingCycle: "YEARLY" as const,
    autoRenew: sub.autoRenew,
    recentLedger: recentLedger.map((l) => ({
      ...l,
      createdAt: l.createdAt.toISOString(),
    })),
  };
}

/**
 * Spends or reserves credits for a task:
 * 1. Consumes annual plan credits FIRST (they expire sooner).
 * 2. Consumes purchased credit pack balance ONLY for any remainder.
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
      error: `Insufficient credits. Need ${amount} credits, available ${wallet.totalAvailableCredits} (${wallet.annualCreditsRemaining} plan + ${wallet.topUpCreditsBalance} pack credits).`,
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
      note: note || `Reserved/spent ${spentMonthly} plan credit(s) on task.`,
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
      note: note || `Reserved/spent ${spentTopUp} pack credit(s) on task.`,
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
 * Credits purchased pack credits or refunds to the user's top-up pool.
 */
export async function topUpCredits(params: {
  userId: string;
  amount: number;
  reference?: string;
  note?: string;
  entryType?: "TOP_UP_PURCHASE" | "TASK_REFUND" | "ADMIN_ADJUSTMENT";
  taskId?: string | null;
}) {
  const {
    userId,
    amount,
    reference,
    note,
    entryType = "TOP_UP_PURCHASE",
    taskId,
  } = params;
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
    note: note || `Credited ${amount} pack credit(s).`,
  });

  return {
    topUpCreditsBalance: nextTopUp,
    monthlyCreditsRemaining: wallet.monthlyCreditsRemaining,
    totalAvailableCredits: wallet.monthlyCreditsRemaining + nextTopUp,
  };
}

/**
 * Refunds task credits according to live parametric cancellation policy:
 * - PRE_ASSIGN (before agent assigned): 100% refund
 * - DISPATCHED (after agent assigned/en route): 50% refund
 * - COMPLETED: 0% refund
 */
export async function refundTaskCredits(params: {
  userId: string;
  taskId: string;
  creditsSpent: number;
  stage: "PRE_ASSIGN" | "DISPATCHED" | "COMPLETED";
  reason?: string;
}) {
  const config = await getPlatformPricingConfig();
  const policy = config.cancellationPolicy;

  const pct =
    params.stage === "PRE_ASSIGN"
      ? policy.preAssignRefundPct
      : params.stage === "DISPATCHED"
        ? policy.dispatchedRefundPct
        : policy.completedRefundPct;

  const refundAmount = Math.max(0, Math.round(params.creditsSpent * (pct / 100)));
  if (refundAmount <= 0) {
    return { refundedCredits: 0, refundPct: pct };
  }

  await topUpCredits({
    userId: params.userId,
    amount: refundAmount,
    taskId: params.taskId,
    entryType: "TASK_REFUND",
    note:
      params.reason ||
      `Cancellation refund (${pct}% — ${refundAmount} credits) for task.`,
  });

  return { refundedCredits: refundAmount, refundPct: pct };
}

/**
 * Activates or upgrades a user's YEARLY subscription tier and grants
 * live-calculated annual included credits from pricingConfigService.
 */
export async function activateSubscription(params: {
  userId: string;
  tier: string;
  creditsOverride?: number;
}) {
  const normalizedTier = normalizeTierKey(params.tier);
  const wallet = await getOrCreateCreditWallet(params.userId);
  const config = await getPlatformPricingConfig();
  const derived = computeDerivedPricing(config);
  const tierInfo = derived.tiers.find((t) => t.tier === normalizedTier);

  const allowance =
    params.creditsOverride !== undefined
      ? params.creditsOverride
      : (tierInfo?.includedCredits ?? 0);

  const db = await getDbReady();
  const now = new Date();

  if (wallet.monthlyCreditsRemaining > 0) {
    await db.insert(creditLedger).values({
      userId: params.userId,
      pool: "MONTHLY",
      entryType: "MONTHLY_EXPIRY",
      delta: -wallet.monthlyCreditsRemaining,
      balanceAfter: 0,
      note: `Reset previous ${wallet.tier} plan credit balance on switch to ${normalizedTier}.`,
    });
  }

  await db
    .update(userSubscriptions)
    .set({
      tier: normalizedTier,
      status: "ACTIVE",
      monthlyCreditsAllowance: allowance,
      monthlyCreditsRemaining: allowance,
      currentPeriodStart: now,
      currentPeriodEnd: addDays(now, 365),
      updatedAt: now,
    })
    .where(eq(userSubscriptions.id, wallet.id));

  if (allowance > 0) {
    await db.insert(creditLedger).values({
      userId: params.userId,
      pool: "MONTHLY",
      entryType: "SUBSCRIPTION_GRANT",
      delta: allowance,
      balanceAfter: allowance,
      note: `Activated ${normalizedTier} yearly plan — granted ${allowance} included annual credits.`,
    });
  }

  return getOrCreateCreditWallet(params.userId);
}
