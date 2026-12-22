import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse } from "@/lib/types/api";
import {
  activateSubscription,
  normalizeTierKey,
} from "@/lib/services/creditLedgerService";
import {
  getPlatformPricingConfig,
  computeDerivedPricing,
} from "@/lib/services/pricingConfigService";
import { notifyUser } from "@/lib/services/notificationService";

// POST /api/v1/subscriptions/upgrade — Activate or upgrade a YEARLY subscription plan
export const POST = withAuth(async (req: NextRequest, { user }) => {
  try {
    const body = await req.json();
    const rawTier = body.tier || body.planId || "";
    const normalizedTier = normalizeTierKey(
      String(rawTier).replace(/^plan-/i, "")
    );

    if (!["FREE", "BASIC", "STANDARD", "PREMIUM"].includes(normalizedTier)) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid plan tier. Must be FREE, BASIC, STANDARD, or PREMIUM.",
          },
        },
        { status: 400 }
      );
    }

    const isAdmin = user.role === "ADMIN" || user.role === "SUPER_ADMIN";
    if (!isAdmin && normalizedTier !== "FREE") {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "PAYMENT_REQUIRED",
            message:
              "Please complete payment via Paystack checkout to activate or upgrade your yearly plan.",
          },
        },
        { status: 402 }
      );
    }

    const config = await getPlatformPricingConfig();
    const derived = computeDerivedPricing(config);
    const tierInfo = derived.tiers.find((t) => t.tier === normalizedTier);

    const wallet = await activateSubscription({
      userId: user.sub,
      tier: normalizedTier,
    });

    await notifyUser({
      userId: user.sub,
      type: "PAYMENT",
      title: `${tierInfo?.label || normalizedTier} Yearly Plan Activated`,
      body: `Your Oversite ${tierInfo?.label || normalizedTier} yearly subscription is now active with ${wallet.annualCreditsAllowance} included annual credits and ${tierInfo?.topUpDiscountPct || 0}% off Credit Pack top-ups.`,
      sendEmail: true,
      emailTemplate: "TASK_UPDATE",
      emailBadgeText: "Subscription Active",
      actionPath: "/billing",
      ctaLabel: "View Credit Wallet",
    });

    return NextResponse.json<
      ApiResponse<{
        planId: string;
        tier: string;
        billingCycle: "YEARLY";
        status: string;
        yearlyPriceNgn: number;
        platformFeeNgn: number;
        includedCredits: number;
        currency: string;
        effectiveDate: string;
        renewalDate: string;
      }>
    >({
      success: true,
      data: {
        planId: `plan-${normalizedTier.toLowerCase()}`,
        tier: normalizedTier,
        billingCycle: "YEARLY",
        status: "ACTIVE",
        yearlyPriceNgn: tierInfo?.yearlyPriceNgn ?? 0,
        platformFeeNgn: tierInfo?.platformFeeNgn ?? 0,
        includedCredits: wallet.annualCreditsAllowance,
        currency: "NGN",
        effectiveDate: wallet.currentPeriodStart,
        renewalDate: wallet.currentPeriodEnd,
      },
      message: `Successfully activated ${tierInfo?.label || normalizedTier} yearly plan (${wallet.annualCreditsAllowance} credits included).`,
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
