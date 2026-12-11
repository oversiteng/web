export interface ParametricModuleInput {
  moduleType: string;
  label: string;
  clientCredits: number;
  /** Optional explicit NGN override for agent pay; if null/undefined, auto-calculated from defaultAgentPayoutPct */
  agentPayOverrideNgn?: number | null;
  defaultTurnaroundHours: number;
  supportsTierDiscount?: boolean;
}

export interface ParametricTierInput {
  tier: "FREE" | "BASIC" | "STANDARD" | "PREMIUM";
  label: string;
  tagline: string;
  yearlyPriceNgn: number;
  platformFeeNgn: number;
  topUpDiscountPct: number;
  vulnTestDiscountPct: number;
  maxListedProperties: number;
  assignSlaHours: number;
  includesPersonalManager: boolean;
  reportingSummary: string;
  accountManagerLabel: string;
}

export interface ParametricPackInput {
  id: "STARTER" | "VALUE" | "PRO" | "ENTERPRISE";
  label: string;
  credits: number;
  validityMonths: number;
}

export interface ParametricCancellationPolicy {
  preAssignRefundPct: number; // 100%
  dispatchedRefundPct: number; // 50%
  completedRefundPct: number; // 0%
  agentMobilizationCompPct: number; // 35%
}

export interface ParametricTreasurySplit {
  infraReservePct: number; // 20%
  oversightStaffPct: number; // 35%
  netProfitPct: number; // 45%
}

export interface ParametricPricingConfig {
  version: number;
  creditValueNgn: number; // Constant base credit value (₦500)
  singleTaskCreditRateNgn: number; // Pilot single-task rate for Free users (₦600)
  defaultAgentPayoutPct: number; // 40% (₦200/credit at ₦500/cr)
  maxAgentPayoutCeilingPct: number; // Guardrail warning ceiling (55%)
  outerZoneMultiplier: number; // 1.5x
  complexityMultiplier: number; // 2.0x
  retestDiscountPct: number; // 50%
  usdFxRateNgn: number; // 1500
  paystackFeePct: number; // 1.5%
  paystackFeeCapNgn: number; // 2000
  minWithdrawalNgn: number; // 5000
  modules: ParametricModuleInput[];
  tiers: ParametricTierInput[];
  packs: ParametricPackInput[];
  cancellationPolicy: ParametricCancellationPolicy;
  treasurySplit: ParametricTreasurySplit;
  updatedAt: string;
}

export const DEFAULT_PARAMETRIC_PRICING_CONFIG: ParametricPricingConfig = {
  version: 3,
  creditValueNgn: 500,
  singleTaskCreditRateNgn: 600,
  defaultAgentPayoutPct: 40,
  maxAgentPayoutCeilingPct: 55,
  outerZoneMultiplier: 1.5,
  complexityMultiplier: 2.0,
  retestDiscountPct: 50,
  usdFxRateNgn: 1500,
  paystackFeePct: 1.5,
  paystackFeeCapNgn: 2000,
  minWithdrawalNgn: 5000,
  modules: [
    {
      moduleType: "QUICK_ERRANDS",
      label: "Quick Errands",
      clientCredits: 20,
      agentPayOverrideNgn: null,
      defaultTurnaroundHours: 24,
    },
    {
      moduleType: "DOCUMENT_PROCESSING",
      label: "Document Processing",
      clientCredits: 20,
      agentPayOverrideNgn: null,
      defaultTurnaroundHours: 24,
    },
    {
      moduleType: "LEGAL_ADVISORY",
      label: "Legal Advisory",
      clientCredits: 40,
      agentPayOverrideNgn: null,
      defaultTurnaroundHours: 48,
    },
    {
      moduleType: "LAW_ENFORCEMENT",
      label: "Law Enforcement Liaison",
      clientCredits: 60,
      agentPayOverrideNgn: null,
      defaultTurnaroundHours: 48,
    },
    {
      moduleType: "PROJECT_WATCH",
      label: "Project Review",
      clientCredits: 100,
      agentPayOverrideNgn: null,
      defaultTurnaroundHours: 72,
    },
    {
      moduleType: "DUE_DILIGENCE",
      label: "Due Diligence",
      clientCredits: 100,
      agentPayOverrideNgn: null,
      defaultTurnaroundHours: 72,
    },
    {
      moduleType: "PROPERTY_OVERSITE",
      label: "Property Oversite",
      clientCredits: 200,
      agentPayOverrideNgn: null,
      defaultTurnaroundHours: 72,
    },
    {
      moduleType: "VULNERABILITY_TEST",
      label: "Vulnerability Test",
      clientCredits: 700,
      agentPayOverrideNgn: null,
      defaultTurnaroundHours: 120,
      supportsTierDiscount: true,
    },
  ],
  tiers: [
    {
      tier: "FREE",
      label: "Free",
      tagline: "Pilot & pay-as-you-go access",
      yearlyPriceNgn: 0,
      platformFeeNgn: 0,
      topUpDiscountPct: 0,
      vulnTestDiscountPct: 0,
      maxListedProperties: 0,
      assignSlaHours: 48,
      includesPersonalManager: false,
      reportingSummary: "Per-task reports",
      accountManagerLabel: "Standard support",
    },
    {
      tier: "BASIC",
      label: "Basic",
      tagline: "Diaspora individuals with light, occasional needs",
      yearlyPriceNgn: 40000,
      platformFeeNgn: 10000,
      topUpDiscountPct: 5,
      vulnTestDiscountPct: 0,
      maxListedProperties: 1,
      assignSlaHours: 24,
      includesPersonalManager: false,
      reportingSummary: "Per-task reports + 2 Expert Review Reports/yr",
      accountManagerLabel: "Shared support (WhatsApp, email)",
    },
    {
      tier: "STANDARD",
      label: "Standard",
      tagline: "Owners of one active property or project",
      yearlyPriceNgn: 105000,
      platformFeeNgn: 30000,
      topUpDiscountPct: 10,
      vulnTestDiscountPct: 5,
      maxListedProperties: 1,
      assignSlaHours: 12,
      includesPersonalManager: false,
      reportingSummary: "Monthly summary + Quarterly Expert Review Report",
      accountManagerLabel: "Named support contact",
    },
    {
      tier: "PREMIUM",
      label: "Premium",
      tagline: "Developers, landlords & multi-property families",
      yearlyPriceNgn: 260000,
      platformFeeNgn: 90000,
      topUpDiscountPct: 15,
      vulnTestDiscountPct: 20,
      maxListedProperties: 3,
      assignSlaHours: 2,
      includesPersonalManager: true,
      reportingSummary:
        "Monthly report + Quarterly portfolio call + Bi-Monthly Expert Review",
      accountManagerLabel: "Dedicated accredited manager",
    },
  ],
  packs: [
    { id: "STARTER", label: "Starter Pack", credits: 50, validityMonths: 12 },
    { id: "VALUE", label: "Value Pack", credits: 150, validityMonths: 12 },
    { id: "PRO", label: "Pro Pack", credits: 400, validityMonths: 12 },
    { id: "ENTERPRISE", label: "Enterprise Pack", credits: 1000, validityMonths: 12 },
  ],
  cancellationPolicy: {
    preAssignRefundPct: 100,
    dispatchedRefundPct: 50,
    completedRefundPct: 0,
    agentMobilizationCompPct: 35,
  },
  treasurySplit: {
    infraReservePct: 20,
    oversightStaffPct: 35,
    netProfitPct: 45,
  },
  updatedAt: new Date().toISOString(),
};

/**
 * Pure deterministic calculator:
 * Given ANY ParametricPricingConfig, recalculates EVERY downstream number:
 * - Subscription included credits, credit value, max agent liability & gross profit
 * - Module implied NGN value, default fair Agent Pay, Oversite margin, and discounted credits
 * - Credit pack prices across Free, Basic, Standard & Premium tiers
 * - Fulfillment reserve per unspent credit
 */
export function computeDerivedPricing(config: ParametricPricingConfig) {
  const creditVal = Math.max(1, Number(config.creditValueNgn || 500));
  const agentPct = Math.min(90, Math.max(5, Number(config.defaultAgentPayoutPct || 40))) / 100;
  const fx = Math.max(1, Number(config.usdFxRateNgn || 1500));
  const fulfillmentReservePerCreditNgn = Math.round(creditVal * agentPct);

  const derivedTiers = config.tiers.map((t) => {
    const yearlyPrice = Math.max(0, Number(t.yearlyPriceNgn || 0));
    const platformFee = Math.min(yearlyPrice, Math.max(0, Number(t.platformFeeNgn || 0)));
    const includedCreditsValueNgn = Math.max(0, yearlyPrice - platformFee);
    const includedCredits =
      yearlyPrice > 0 ? Math.floor(includedCreditsValueNgn / creditVal) : 0;
    const maxAgentLiabilityNgn = includedCredits * fulfillmentReservePerCreditNgn;
    const taskGrossMarginNgn = Math.max(0, includedCreditsValueNgn - maxAgentLiabilityNgn);
    const totalOversiteProfitNgn = platformFee + taskGrossMarginNgn;
    const grossMarginPct =
      yearlyPrice > 0 ? Number(((totalOversiteProfitNgn / yearlyPrice) * 100).toFixed(1)) : 0;
    const platformFeePct =
      yearlyPrice > 0 ? Number(((platformFee / yearlyPrice) * 100).toFixed(1)) : 0;

    return {
      ...t,
      includedCredits,
      includedCreditsValueNgn,
      platformFeePct,
      maxAgentLiabilityNgn,
      taskGrossMarginNgn,
      totalOversiteProfitNgn,
      grossMarginPct,
      yearlyPriceUsd: yearlyPrice > 0 ? Math.round(yearlyPrice / fx) : 0,
    };
  });

  const standardTier = derivedTiers.find((t) => t.tier === "STANDARD");
  const premiumTier = derivedTiers.find((t) => t.tier === "PREMIUM");

  const derivedModules = config.modules.map((m) => {
    const credits = Math.max(1, Math.round(Number(m.clientCredits || 1)));
    const impliedNgnValue = credits * creditVal;
    const singleTaskNgnValue = credits * Math.max(creditVal, Number(config.singleTaskCreditRateNgn || 600));
    const defaultAgentPayoutNgn =
      typeof m.agentPayOverrideNgn === "number" && m.agentPayOverrideNgn > 0
        ? Math.round(m.agentPayOverrideNgn)
        : Math.round(impliedNgnValue * agentPct);
    const oversiteGrossMarginNgn = Math.max(0, impliedNgnValue - defaultAgentPayoutNgn);
    const grossMarginPct =
      impliedNgnValue > 0
        ? Number(((oversiteGrossMarginNgn / impliedNgnValue) * 100).toFixed(1))
        : 0;
    const standardDiscountedCredits = m.supportsTierDiscount
      ? Math.round(credits * (1 - (standardTier?.vulnTestDiscountPct || 0) / 100))
      : credits;
    const premiumDiscountedCredits = m.supportsTierDiscount
      ? Math.round(credits * (1 - (premiumTier?.vulnTestDiscountPct || 0) / 100))
      : credits;

    return {
      ...m,
      clientCredits: credits,
      impliedNgnValue,
      singleTaskNgnValue,
      defaultAgentPayoutNgn,
      oversiteGrossMarginNgn,
      grossMarginPct,
      standardDiscountedCredits,
      premiumDiscountedCredits,
    };
  });

  const derivedPacks = config.packs.map((p) => {
    const basePriceNgn = Math.round(p.credits * creditVal);
    const pricesByTier: Record<string, number> = {};
    for (const t of derivedTiers) {
      const disc = Math.min(50, Math.max(0, Number(t.topUpDiscountPct || 0))) / 100;
      pricesByTier[t.tier] = Math.round(basePriceNgn * (1 - disc));
    }
    return {
      ...p,
      basePriceNgn,
      basePriceUsd: Math.round(basePriceNgn / fx),
      pricesByTier,
    };
  });

  return {
    config,
    fulfillmentReservePerCreditNgn,
    tiers: derivedTiers,
    modules: derivedModules,
    packs: derivedPacks,
  };
}

/**
 * Computes the exact credit cost for a task given module, tier, and multipliers.
 */
export function calculateTaskCredits(params: {
  config: ParametricPricingConfig;
  moduleType: string;
  userTier?: string | null;
  isOuterZone?: boolean;
  isComplex?: boolean;
  isRetest?: boolean;
}): {
  baseCredits: number;
  finalCredits: number;
  impliedNgnValue: number;
  suggestedAgentPayoutNgn: number;
} {
  const derived = computeDerivedPricing(params.config);
  const mod =
    derived.modules.find((m) => m.moduleType === params.moduleType) ||
    derived.modules[0];

  const tierKey = String(params.userTier || "FREE").toUpperCase();
  let credits = mod.clientCredits;

  if (mod.supportsTierDiscount) {
    if (tierKey === "PREMIUM") credits = mod.premiumDiscountedCredits;
    else if (tierKey === "STANDARD") credits = mod.standardDiscountedCredits;
  }

  if (params.isRetest && params.moduleType === "VULNERABILITY_TEST") {
    credits = Math.round(credits * (1 - (params.config.retestDiscountPct || 50) / 100));
  }

  let multiplier = 1;
  if (params.isOuterZone) multiplier *= params.config.outerZoneMultiplier || 1.5;
  if (params.isComplex) multiplier *= params.config.complexityMultiplier || 2.0;

  const finalCredits = Math.max(1, Math.round(credits * multiplier));
  const impliedNgnValue = finalCredits * params.config.creditValueNgn;
  const suggestedAgentPayoutNgn = Math.round(
    mod.defaultAgentPayoutNgn * multiplier
  );

  return {
    baseCredits: mod.clientCredits,
    finalCredits,
    impliedNgnValue,
    suggestedAgentPayoutNgn,
  };
}
