import { TaskModule } from "@/lib/types/task";

/**
 * Service Turnaround Floor (in hours).
 * Services cannot be scheduled or promised in less time than these limits.
 */
export const SERVICE_MINIMUM_HOURS: Record<TaskModule, number> = {
  QUICK_ERRANDS: 8,
  PROPERTY_OVERSITE: 24,
  PROJECT_WATCH: 48,
  DUE_DILIGENCE: 72, // 3 days
  LEGAL_ADVISORY: 168, // 1 week (7 days)
  LAW_ENFORCEMENT: 8, // Emergency Liaison SLA
  VULNERABILITY_TEST: 24,
};

/**
 * Maps Agent Target hours to Client Promised hours using the progressive buffer table.
 *
 * Rules:
 * - 8 hrs  -> 16 hrs (+8)
 * - 12 hrs -> 24 hrs (+12)
 * - 24 hrs -> 48 hrs (+24)
 * - 48 hrs (2d) -> 84 hrs (3.5d)
 * - 72 hrs (3d) -> 108 hrs (4.5d)
 * - 168 hrs (1w) -> 240 hrs (10d)
 * - 336 hrs (2w) -> 432 hrs (18d)
 * - 504+ hrs (3w+) -> +120 hrs (+5 days)
 */
export function calculateClientBufferedHours(agentHours: number): number {
  if (agentHours <= 8) return 16;
  if (agentHours <= 12) return 24;
  if (agentHours <= 24) return 48;
  if (agentHours <= 48) return 84; // 3.5 days
  if (agentHours <= 72) return 108; // 4.5 days
  if (agentHours <= 168) return 240; // 10 days
  if (agentHours <= 336) return 432; // 18 days
  // 3 weeks and above: add 5 days (120 hours)
  return agentHours + 120;
}

export interface WaypointItem {
  address: string;
  latitude?: number;
  longitude?: number;
  contactPerson?: string;
  instructions?: string;
  stopOrder: number;
}

export interface PurchaseItem {
  name: string;
  estimatedCostNgn: number;
  quantity?: number;
  notes?: string;
}

export interface PricingCalculationInput {
  moduleType: TaskModule;
  requestedHours?: number;
  waypoints?: WaypointItem[];
  requiresOfficialDocs?: boolean;
  purchaseItems?: PurchaseItem[];
  isExpress?: boolean;
  perimeterScale?: "standard" | "large" | "estate"; // for land/property
  v3Override?: {
    creditsRequired: number;
    creditValueNgn: number;
    agentPayoutNgn: number;
  };
}

export interface PricingBreakdown {
  baseFee: number;
  transitFee: number;
  stopsCount: number;
  officialDocsFee: number;
  purchaseItemsTotal: number;
  urgencyMultiplier: number;
  urgencySurcharge: number;
  totalNgn: number;
  creditsRequired?: number;
  creditValueNgn?: number;
  agentPayoutNgn?: number;
  pricingMode: "AUTOMATED" | "MANUAL_QUOTE";
  agentTargetHours: number;
  clientPromisedHours: number;
  requiresAdminQuote: boolean;
  manualQuoteReason?: string;
}

/**
 * Base service charges (in NGN)
 */
export const BASE_FEES: Record<TaskModule, number> = {
  QUICK_ERRANDS: 15000,
  PROPERTY_OVERSITE: 35000,
  PROJECT_WATCH: 45000,
  DUE_DILIGENCE: 50000,
  LEGAL_ADVISORY: 50000,
  LAW_ENFORCEMENT: 75000,
  VULNERABILITY_TEST: 65000,
};

export const EXTRA_STOP_FEE = 7500; // Flat transport stipend per extra waypoint
export const OFFICIAL_DOCS_FEE = 15000; // Registry & certification filing fee allowance

/**
 * Default platform margin / deduction percentage when auto-suggesting Agent Task Pay
 * before Admin sets an explicit custom `agentPayoutNgn`.
 * Aligned with V3 default 40% Agent Payout -> 60% platform gross margin.
 */
export const DEFAULT_PLATFORM_DEDUCTION_PCT = 60;

/**
 * Resolves the Dual-Pricing values for a task:
 * - `clientPriceNgn`: What the End User pays Oversite (e.g. ₦1,000)
 * - `agentPayoutNgn`: What the Field Operative sees and gets credited upon completion (e.g. ₦700)
 * - `platformMarginNgn`: Oversite's retained gross margin (`clientPriceNgn - agentPayoutNgn`)
 * - `isAgentPayExplicitlySet`: Whether Admin has explicitly set `agentPayoutNgn` on this task
 */
export function resolveTaskDualPricing(
  taskRow: {
    moduleType?: string | null;
    propertyId?: string | null;
    pricingMode?: string | null;
    quoteStatus?: string | null;
    priceNgn?: string | number | null;
    pricingBreakdown?: unknown;
    formData?: unknown;
  },
  deductionPct: number = DEFAULT_PLATFORM_DEDUCTION_PCT
): {
  clientPriceNgn: number;
  agentPayoutNgn: number;
  platformMarginNgn: number;
  isAgentPayExplicitlySet: boolean;
  isSubscriptionIncluded: boolean;
} {
  const breakdown =
    taskRow.pricingBreakdown && typeof taskRow.pricingBreakdown === "object"
      ? (taskRow.pricingBreakdown as Record<string, any>)
      : {};
  const form =
    taskRow.formData && typeof taskRow.formData === "object"
      ? (taskRow.formData as Record<string, any>)
      : {};

  // Property Oversight & property intelligence tasks are covered by the owner's subscription (₦0 client fee)
  const isSubscriptionIncluded = Boolean(
    taskRow.pricingMode === "SUBSCRIPTION_INCLUDED" ||
      taskRow.quoteStatus === "INCLUDED_IN_SUBSCRIPTION" ||
      breakdown.isSubscriptionIncluded ||
      form.isSubscriptionIncluded ||
      form.isPropertyIntelTask ||
      (taskRow.moduleType === "PROPERTY_OVERSITE" && taskRow.propertyId)
  );

  const rawClientPrice = taskRow.priceNgn ? parseFloat(String(taskRow.priceNgn)) : 0;
  const clientPriceNgn = isSubscriptionIncluded ? 0 : rawClientPrice;

  const explicitAgentPay =
    breakdown.agentPayoutNgn !== undefined && breakdown.agentPayoutNgn !== null
      ? Number(breakdown.agentPayoutNgn)
      : form.agentPayoutNgn !== undefined && form.agentPayoutNgn !== null
        ? Number(form.agentPayoutNgn)
        : null;

  const isAgentPayExplicitlySet =
    explicitAgentPay !== null && !Number.isNaN(explicitAgentPay) && explicitAgentPay >= 0;

  const agentPayoutNgn = isAgentPayExplicitlySet
    ? explicitAgentPay!
    : isSubscriptionIncluded
      ? 10500
      : clientPriceNgn > 0
        ? Math.round(clientPriceNgn * ((100 - deductionPct) / 100))
        : 0;

  const platformMarginNgn = isSubscriptionIncluded
    ? 0
    : Math.max(0, clientPriceNgn - agentPayoutNgn);

  return {
    clientPriceNgn,
    agentPayoutNgn,
    platformMarginNgn,
    isAgentPayExplicitlySet,
    isSubscriptionIncluded,
  };
}

/**
 * Formats an anonymized Operative ID badge from a UUID or string (`OS-123ABC`).
 */
export function formatOperativeCode(agentId?: string | null): string {
  if (!agentId) return "OS-UNASSIGNED";
  const clean = agentId.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return `OS-${clean.slice(0, 6) || "000000"}`;
}

/**
 * Computes the itemized quotation and SLA metrics.
 */
export function calculateTaskPricing(input: PricingCalculationInput): PricingBreakdown {
  const {
    moduleType,
    waypoints = [],
    requiresOfficialDocs = false,
    purchaseItems = [],
    isExpress = false,
    perimeterScale = "standard",
  } = input;

  // 1. Enforce minimum turnaround floor & inward QA buffer when client specifies turnaround
  const minFloor = SERVICE_MINIMUM_HOURS[moduleType] || 8;
  let agentTargetHours: number;
  let clientPromisedHours: number;

  if (typeof input.requestedHours === "number" && Number.isFinite(input.requestedHours) && input.requestedHours > 0) {
    // Client explicitly chose their target SLA (e.g. 72h): honor it and buffer agent turnaround inward (~70%)
    clientPromisedHours = Math.max(Math.round(input.requestedHours), minFloor);
    agentTargetHours = Math.max(6, Math.round(clientPromisedHours * 0.7));
  } else {
    agentTargetHours = minFloor;
    clientPromisedHours = calculateClientBufferedHours(agentTargetHours);
  }

  // 2. Base Fee + Scale Adjustments (prefer live V3 parametric config when provided)
  const v3 = input.v3Override;
  let baseFee = v3 ? v3.creditsRequired * v3.creditValueNgn : BASE_FEES[moduleType] || 20000;
  if (!v3 && moduleType === "PROPERTY_OVERSITE") {
    if (perimeterScale === "large") baseFee += 15000;
    if (perimeterScale === "estate") baseFee += 40000;
  }

  // 3. Multi-Stop Transit Fees (first stop is included in base fee)
  const stopsCount = Math.max(waypoints.length, 1);
  const extraStops = Math.max(0, stopsCount - 1);
  const transitFee = v3 ? 0 : extraStops * EXTRA_STOP_FEE;

  // 4. Official Docs & Government Verification
  const officialDocsFee = v3 ? 0 : requiresOfficialDocs ? OFFICIAL_DOCS_FEE : 0;

  // 5. Purchase Items Total (pass-through procurement cost)
  const purchaseItemsTotal = purchaseItems.reduce((acc, item) => {
    const cost = item.estimatedCostNgn || 0;
    const qty = item.quantity || 1;
    return acc + cost * qty;
  }, 0);

  // 6. Urgency Surcharge
  const urgencyMultiplier = isExpress ? 1.3 : 1.0;
  const subtotal = baseFee + transitFee + officialDocsFee;
  const urgencySurcharge = !v3 && isExpress ? Math.round(subtotal * 0.3) : 0;

  // 7. Check if task needs Manual Admin Pricing Review
  let requiresAdminQuote = false;
  let manualQuoteReason: string | undefined;

  if (purchaseItemsTotal > 100000) {
    requiresAdminQuote = true;
    manualQuoteReason = "High-value purchase procurement requires admin verification.";
  } else if (stopsCount > 4) {
    requiresAdminQuote = true;
    manualQuoteReason = "Route includes 5+ waypoints; requires custom transit dispatch review.";
  } else if (moduleType === "LAW_ENFORCEMENT") {
    requiresAdminQuote = true;
    manualQuoteReason = "Law enforcement deployment scope requires dispatch supervisor assessment.";
  }

  const totalNgn = subtotal + urgencySurcharge + purchaseItemsTotal;
  const agentPayoutNgn = v3
    ? v3.agentPayoutNgn
    : Math.round(totalNgn * ((100 - DEFAULT_PLATFORM_DEDUCTION_PCT) / 100));

  return {
    baseFee,
    transitFee,
    stopsCount,
    officialDocsFee,
    purchaseItemsTotal,
    urgencyMultiplier,
    urgencySurcharge,
    totalNgn,
    creditsRequired: v3 ? v3.creditsRequired : Math.max(1, Math.round(totalNgn / 500)),
    creditValueNgn: v3 ? v3.creditValueNgn : 500,
    agentPayoutNgn,
    pricingMode: requiresAdminQuote ? "MANUAL_QUOTE" : "AUTOMATED",
    agentTargetHours,
    clientPromisedHours,
    requiresAdminQuote,
    manualQuoteReason,
  };
}
