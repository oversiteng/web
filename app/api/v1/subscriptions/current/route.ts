import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse } from "@/lib/types/api";
import {
  getOrCreateCreditWallet,
  normalizeTierKey,
} from "@/lib/services/creditLedgerService";
import {
  getPlatformPricingConfig,
  computeDerivedPricing,
} from "@/lib/services/pricingConfigService";

export interface CurrentSubscriptionResponse {
  planId: string;
  name: string;
  tier: "FREE" | "BASIC" | "STANDARD" | "PREMIUM";
  priceNgn: number;
  billingCycle: "yearly";
  status: "ACTIVE" | "EXPIRED" | "CANCELLED";
  includedCredits: number;
  creditsRemaining: number;
  topUpCreditsBalance: number;
  features: string[];
  startDate: string;
  renewalDate: string;
}

// GET /api/v1/subscriptions/current - Get current user's live yearly subscription
export const GET = withAuth(async (_req: NextRequest, { user }) => {
  try {
    const [wallet, config] = await Promise.all([
      getOrCreateCreditWallet(user.sub),
      getPlatformPricingConfig(),
    ]);
    const derived = computeDerivedPricing(config);
    const tierKey = normalizeTierKey(wallet.tier);
    const tierInfo = derived.tiers.find((t) => t.tier === tierKey);

    const subscription: CurrentSubscriptionResponse = {
      planId: `plan-${tierKey.toLowerCase()}`,
      name: tierInfo ? `${tierInfo.label} Plan` : `${tierKey} Plan`,
      tier: tierKey,
      priceNgn: tierInfo?.yearlyPriceNgn ?? 0,
      billingCycle: "yearly",
      status: (wallet.status as any) || "ACTIVE",
      includedCredits: tierInfo?.includedCredits ?? wallet.monthlyCreditsAllowance ?? 0,
      creditsRemaining: wallet.monthlyCreditsRemaining ?? 0,
      topUpCreditsBalance: wallet.topUpCreditsBalance ?? 0,
      features: tierInfo
        ? [
            `${tierInfo.includedCredits} included annual credits`,
            `Up to ${tierInfo.maxListedProperties} listed ${tierInfo.maxListedProperties === 1 ? "property" : "properties"}`,
            `${tierInfo.topUpDiscountPct}% off Credit Pack top-ups`,
            tierInfo.accountManagerLabel,
          ]
        : ["Pay-as-you-go with Credit Packs"],
      startDate: wallet.currentPeriodStart
        ? new Date(wallet.currentPeriodStart).toISOString()
        : new Date().toISOString(),
      renewalDate: wallet.currentPeriodEnd
        ? new Date(wallet.currentPeriodEnd).toISOString()
        : new Date().toISOString(),
    };

    return NextResponse.json<ApiResponse<CurrentSubscriptionResponse>>({
      success: true,
      data: subscription,
      message: "Current subscription retrieved",
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: (error as Error).message } },
      { status: 500 }
    );
  }
});
