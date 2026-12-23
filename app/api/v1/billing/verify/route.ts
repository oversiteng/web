import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { getDbReady } from "@/lib/db/client";
import { creditLedger, userPaymentMethods } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import {
  activateSubscription,
  topUpCredits,
  normalizeTierKey,
} from "@/lib/services/creditLedgerService";
import {
  getPlatformPricingConfig,
  computeDerivedPricing,
} from "@/lib/services/pricingConfigService";
import { notifyUser } from "@/lib/services/notificationService";

export const runtime = "nodejs";

const PAYSTACK_BASE = "https://api.paystack.co";

/**
 * POST /api/v1/billing/verify
 * Verifies a Paystack transaction for a Yearly Plan or Credit Pack purchase.
 * Strictly requires Paystack API status === "success" before activating or crediting.
 * Saves the card authorization returned by Paystack when reusable.
 */
export const POST = withAuth(async (req: NextRequest, { user }) => {
  try {
    const body = await req.json().catch(() => ({}));
    const reference = String(body.reference || body.ref || body.trxref || "").trim();

    if (!reference) {
      return NextResponse.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Payment reference is required." },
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
    // Idempotency check via credit_ledger reference
    const existingEntry = await db
      .select({ id: creditLedger.id })
      .from(creditLedger)
      .where(and(eq(creditLedger.reference, reference), eq(creditLedger.userId, user.sub)))
      .limit(1);

    if (existingEntry.length > 0) {
      return NextResponse.json({
        success: true,
        alreadyProcessed: true,
        message: "Payment already verified and applied.",
      });
    }

    const verifyRes = await fetch(
      `${PAYSTACK_BASE}/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/json",
        },
      }
    );
    const verifyJson = await verifyRes.json();

    if (!verifyRes.ok || !verifyJson.status || verifyJson.data?.status !== "success") {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "PAYMENT_NOT_CONFIRMED",
            message:
              verifyJson?.data?.gateway_response ||
              "Payment has not been completed or could not be confirmed with Paystack.",
          },
        },
        { status: 400 }
      );
    }

    const meta = (verifyJson.data?.metadata || {}) as Record<string, any>;
    if (meta.userId && meta.userId !== user.sub) {
      return NextResponse.json(
        {
          success: false,
          error: { code: "FORBIDDEN", message: "Payment belongs to another account." },
        },
        { status: 403 }
      );
    }

    const kind = String(meta.kind || "").toUpperCase();
    const auth = verifyJson.data?.authorization;

    // Save reusable card authorization returned by Paystack (no raw card numbers ever stored)
    if (auth?.authorization_code && auth?.last4) {
      try {
        const existingCards = await db
          .select()
          .from(userPaymentMethods)
          .where(
            and(
              eq(userPaymentMethods.userId, user.sub),
              eq(userPaymentMethods.last4, String(auth.last4))
            )
          )
          .limit(1);

        if (existingCards.length === 0) {
          await db.insert(userPaymentMethods).values({
            userId: user.sub,
            authorizationCode: String(auth.authorization_code),
            cardType: String(auth.card_type || "card").trim(),
            brand: String(auth.brand || auth.card_type || "Card").trim(),
            last4: String(auth.last4).slice(-4),
            expiryMonth: String(auth.exp_month || "12").padStart(2, "0"),
            expiryYear: String(auth.exp_year || "2030"),
            bank: auth.bank ? String(auth.bank) : null,
            isDefault: true,
          });
        }
      } catch {
        // Non-blocking card save failure
      }
    }

    const config = await getPlatformPricingConfig();
    const derived = computeDerivedPricing(config);

    if (kind === "SUBSCRIPTION") {
      const tierKey = normalizeTierKey(String(meta.tier || "BASIC"));
      const tierInfo = derived.tiers.find((t) => t.tier === tierKey);
      const wallet = await activateSubscription({
        userId: user.sub,
        tier: tierKey,
      });

      await notifyUser({
        userId: user.sub,
        type: "PAYMENT",
        title: `${tierInfo?.label || tierKey} Yearly Plan Activated`,
        body: `Payment confirmed. Your ${tierInfo?.label || tierKey} yearly plan is now active with ${wallet.annualCreditsAllowance} included credits.`,
        sendEmail: true,
        emailTemplate: "TASK_UPDATE",
        emailBadgeText: "Subscription Active",
        actionPath: "/billing",
        ctaLabel: "View Credit Wallet",
      });

      return NextResponse.json({
        success: true,
        data: { kind, tier: tierKey, creditsGranted: wallet.annualCreditsAllowance },
        message: `${tierInfo?.label || tierKey} yearly plan activated! ${wallet.annualCreditsAllowance} credits added.`,
      });
    }

    if (kind === "CREDIT_PACK") {
      const packId = String(meta.packId || "").toUpperCase();
      const pack = derived.packs.find((p) => p.id.toUpperCase() === packId);
      const creditsToAdd = pack?.credits || Number(meta.credits || 0);
      const result = await topUpCredits({
        userId: user.sub,
        amount: Math.round(creditsToAdd),
        reference,
        note: `Purchased ${pack?.label || packId} (${creditsToAdd} credits, 12-month validity).`,
        entryType: "TOP_UP_PURCHASE",
      });

      await notifyUser({
        userId: user.sub,
        type: "PAYMENT",
        title: `${creditsToAdd} Credits Added`,
        body: `Payment confirmed. ${creditsToAdd} prepaid pack credits have been added to your wallet.`,
        sendEmail: true,
        emailTemplate: "TASK_UPDATE",
        emailBadgeText: "Credits Added",
        actionPath: "/billing",
        ctaLabel: "View Credit Wallet",
      });

      return NextResponse.json({
        success: true,
        data: { kind, packId, creditsAdded: creditsToAdd, balance: result },
        message: `Payment verified! ${creditsToAdd} credits added to your balance.`,
      });
    }

    if (kind === "ADD_CARD") {
      return NextResponse.json({
        success: true,
        data: { kind: "ADD_CARD", savedLast4: auth?.last4 || null, brand: auth?.brand || null },
        message: auth?.last4
          ? `${auth.brand || "Card"} •••• ${auth.last4} saved to your account!`
          : "Card verified and saved successfully.",
      });
    }

    return NextResponse.json({
      success: true,
      message: "Payment verified successfully.",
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
