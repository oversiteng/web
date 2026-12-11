import { NextResponse } from "next/server";
import {
  getPlatformPricingConfig,
  computeDerivedPricing,
} from "@/lib/services/pricingConfigService";

export const runtime = "nodejs";

/**
 * GET /api/v1/pricing/config
 * Public read-only endpoint returning live credit weights, yearly subscription tiers,
 * prepaid credit packs, and cancellation rules for Web & Mobile clients.
 * (Strips internal agent payout / treasury margin details from public payload.)
 */
export async function GET() {
  try {
    const config = await getPlatformPricingConfig();
    const derived = computeDerivedPricing(config);

    return NextResponse.json({
      success: true,
      data: {
        creditValueNgn: config.creditValueNgn,
        singleTaskCreditRateNgn: config.singleTaskCreditRateNgn,
        outerZoneMultiplier: config.outerZoneMultiplier,
        complexityMultiplier: config.complexityMultiplier,
        retestDiscountPct: config.retestDiscountPct,
        usdFxRateNgn: config.usdFxRateNgn,
        cancellationPolicy: {
          preAssignRefundPct: config.cancellationPolicy.preAssignRefundPct,
          dispatchedRefundPct: config.cancellationPolicy.dispatchedRefundPct,
          completedRefundPct: config.cancellationPolicy.completedRefundPct,
        },
        tiers: derived.tiers.map((t) => ({
          tier: t.tier,
          label: t.label,
          tagline: t.tagline,
          yearlyPriceNgn: t.yearlyPriceNgn,
          yearlyPriceUsd: t.yearlyPriceUsd,
          platformFeeNgn: t.platformFeeNgn,
          includedCredits: t.includedCredits,
          includedCreditsValueNgn: t.includedCreditsValueNgn,
          topUpDiscountPct: t.topUpDiscountPct,
          vulnTestDiscountPct: t.vulnTestDiscountPct,
          maxListedProperties: t.maxListedProperties,
          assignSlaHours: t.assignSlaHours,
          includesPersonalManager: t.includesPersonalManager,
          reportingSummary: t.reportingSummary,
          accountManagerLabel: t.accountManagerLabel,
        })),
        modules: derived.modules.map((m) => ({
          moduleType: m.moduleType,
          label: m.label,
          clientCredits: m.clientCredits,
          defaultTurnaroundHours: m.defaultTurnaroundHours,
          supportsTierDiscount: Boolean(m.supportsTierDiscount),
          standardDiscountedCredits: m.standardDiscountedCredits,
          premiumDiscountedCredits: m.premiumDiscountedCredits,
        })),
        packs: derived.packs,
        updatedAt: config.updatedAt,
      },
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
}
