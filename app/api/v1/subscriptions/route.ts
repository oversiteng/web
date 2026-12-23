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

export interface SubscriptionPlan {
  id: string;
  tier: string;
  name: string;
  priceNgn: number;
  billingCycle: "yearly";
  includedCredits: number;
  features: string[];
  isCurrentPlan: boolean;
}

export const GET = withAuth(async (_req: NextRequest, { user }) => {
  try {
    const [wallet, config] = await Promise.all([
      getOrCreateCreditWallet(user.sub),
      getPlatformPricingConfig(),
    ]);
    const derived = computeDerivedPricing(config);
    const currentTier = normalizeTierKey(wallet.tier);

    const plans: SubscriptionPlan[] = derived.tiers.map((t) => ({
      id: `plan-${t.tier.toLowerCase()}`,
      tier: t.tier,
      name: `${t.label} Plan`,
      priceNgn: t.yearlyPriceNgn,
      billingCycle: "yearly",
      includedCredits: t.includedCredits,
      features: [
        `${t.includedCredits} included annual credits`,
        `Up to ${t.maxListedProperties} listed ${t.maxListedProperties === 1 ? "property" : "properties"}`,
        `${t.topUpDiscountPct}% off Credit Pack top-ups`,
        t.reportingSummary,
        t.accountManagerLabel,
      ],
      isCurrentPlan: currentTier === t.tier,
    }));

    return NextResponse.json<ApiResponse<SubscriptionPlan[]>>({
      success: true,
      data: plans,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: (error as Error).message } },
      { status: 500 }
    );
  }
});
