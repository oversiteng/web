import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { getDbReady } from "@/lib/db/client";
import { userPaymentMethods } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import {
  getPlatformPricingConfig,
  computeDerivedPricing,
} from "@/lib/services/pricingConfigService";
import {
  getOrCreateCreditWallet,
  activateSubscription,
  topUpCredits,
  normalizeTierKey,
} from "@/lib/services/creditLedgerService";
import { notifyUser } from "@/lib/services/notificationService";

export const runtime = "nodejs";

const PAYSTACK_BASE = "https://api.paystack.co";

/**
 * POST /api/v1/billing/charge-card
 * Charges a user's saved Paystack card authorization for a Yearly Plan or Credit Pack.
 * Body: { cardId, kind: "SUBSCRIPTION" | "CREDIT_PACK", tier?, packId? }
 */
export const POST = withAuth(async (req: NextRequest, { user }) => {
  try {
    const body = await req.json().catch(() => ({}));
    const { cardId, tier, packId } = body;
    const kind = String(body.kind || "").toUpperCase();

    if (!cardId) {
      return NextResponse.json(
        {
          success: false,
          error: { code: "CARD_REQUIRED", message: "Please select or add a saved card first." },
        },
        { status: 400 }
      );
    }

    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "GATEWAY_NOT_CONFIGURED",
            message: "Paystack secret key is not configured.",
          },
        },
        { status: 503 }
      );
    }

    const db = await getDbReady();
    const [card] = await db
      .select()
      .from(userPaymentMethods)
      .where(
        and(eq(userPaymentMethods.id, String(cardId)), eq(userPaymentMethods.userId, user.sub))
      )
      .limit(1);

    if (!card || !card.authorizationCode) {
      return NextResponse.json(
        {
          success: false,
          error: { code: "NOT_FOUND", message: "Saved card not found on your account." },
        },
        { status: 404 }
      );
    }

    const config = await getPlatformPricingConfig();
    const derived = computeDerivedPricing(config);

    let amountNgn = 0;
    let tierKey: "FREE" | "BASIC" | "STANDARD" | "PREMIUM" = "BASIC";
    let resolvedPackId = "";
    let creditsToGrant = 0;
    let descriptionLabel = "";

    if (kind === "SUBSCRIPTION") {
      tierKey = normalizeTierKey(String(tier || "").replace(/^plan-/i, ""));
      if (!["BASIC", "STANDARD", "PREMIUM"].includes(tierKey)) {
        return NextResponse.json(
          { success: false, error: { code: "VALIDATION_ERROR", message: "Invalid plan tier." } },
          { status: 400 }
        );
      }
      const tierInfo = derived.tiers.find((t) => t.tier === tierKey);
      if (!tierInfo || tierInfo.yearlyPriceNgn <= 0) {
        return NextResponse.json(
          { success: false, error: { code: "NOT_FOUND", message: "Plan not found." } },
          { status: 404 }
        );
      }
      amountNgn = tierInfo.yearlyPriceNgn;
      creditsToGrant = tierInfo.includedCredits;
      descriptionLabel = `${tierInfo.label} Yearly Plan`;
    } else if (kind === "CREDIT_PACK") {
      const pack = derived.packs.find(
        (p) => p.id.toUpperCase() === String(packId || "").toUpperCase()
      );
      if (!pack) {
        return NextResponse.json(
          { success: false, error: { code: "VALIDATION_ERROR", message: "Unknown credit pack." } },
          { status: 400 }
        );
      }
      const wallet = await getOrCreateCreditWallet(user.sub);
      const userTier = normalizeTierKey(wallet.tier);
      amountNgn = Math.round(Number(pack.pricesByTier?.[userTier] ?? pack.basePriceNgn));
      resolvedPackId = pack.id;
      creditsToGrant = pack.credits;
      descriptionLabel = `${pack.label} (${pack.credits} Credits)`;
    } else {
      return NextResponse.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: 'kind must be "SUBSCRIPTION" or "CREDIT_PACK".' },
        },
        { status: 400 }
      );
    }

    const prefix = kind === "SUBSCRIPTION" ? "OVS_SUB" : "OVS_PACK";
    const reference = `${prefix}_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 7)
      .toUpperCase()}`;

    const chargeRes = await fetch(`${PAYSTACK_BASE}/transaction/charge_authorization`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        authorization_code: card.authorizationCode,
        email: user.email,
        amount: Math.round(amountNgn * 100), // NGN -> kobo
        reference,
        currency: "NGN",
        metadata: {
          userId: user.sub,
          kind,
          tier: kind === "SUBSCRIPTION" ? tierKey : undefined,
          packId: kind === "CREDIT_PACK" ? resolvedPackId : undefined,
          credits: creditsToGrant,
          amountNgn,
        },
      }),
    });

    const chargeJson = await chargeRes.json();
    if (!chargeRes.ok || !chargeJson.status || chargeJson.data?.status !== "success") {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "CHARGE_FAILED",
            message:
              chargeJson?.data?.gateway_response ||
              chargeJson?.message ||
              "Your saved card could not be charged. Please try another card.",
          },
        },
        { status: 402 }
      );
    }

    if (kind === "SUBSCRIPTION") {
      const wallet = await activateSubscription({
        userId: user.sub,
        tier: tierKey,
      });

      await notifyUser({
        userId: user.sub,
        type: "PAYMENT",
        title: `${descriptionLabel} Activated`,
        body: `Charged ₦${amountNgn.toLocaleString()} to ${card.brand} •••• ${card.last4}. ${wallet.annualCreditsAllowance} annual credits are now available.`,
        sendEmail: true,
        emailTemplate: "TASK_UPDATE",
        emailBadgeText: "Subscription Active",
        actionPath: "/billing",
        ctaLabel: "View Credit Wallet",
      });

      return NextResponse.json({
        success: true,
        data: { kind, tier: tierKey, reference, creditsGranted: wallet.annualCreditsAllowance },
        message: `${descriptionLabel} activated! Charged ${card.brand} •••• ${card.last4}.`,
      });
    }

    const result = await topUpCredits({
      userId: user.sub,
      amount: Math.round(creditsToGrant),
      reference,
      note: `Purchased ${descriptionLabel} via ${card.brand} •••• ${card.last4}.`,
      entryType: "TOP_UP_PURCHASE",
    });

    await notifyUser({
      userId: user.sub,
      type: "PAYMENT",
      title: `${creditsToGrant} Credits Added`,
      body: `Charged ₦${amountNgn.toLocaleString()} to ${card.brand} •••• ${card.last4}.`,
      sendEmail: true,
      emailTemplate: "TASK_UPDATE",
      emailBadgeText: "Credits Added",
      actionPath: "/billing",
      ctaLabel: "View Credit Wallet",
    });

    return NextResponse.json({
      success: true,
      data: { kind, packId: resolvedPackId, reference, creditsAdded: creditsToGrant, balance: result },
      message: `${creditsToGrant} credits added! Charged ${card.brand} •••• ${card.last4}.`,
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
