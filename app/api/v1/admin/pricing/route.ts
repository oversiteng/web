import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse } from "@/lib/types/api";
import { getDbReady } from "@/lib/db/client";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";

export interface ModulePricingConfig {
  moduleType: string;
  label: string;
  clientCredits: number;
  baseCostNgn: number;
  agentPayoutNgn: number;
  defaultTurnaroundHours: number;
}

export interface CancellationPolicyConfig {
  fullRefundWindowHours: number;
  inProgressRefundPct: number;
  agentMobilizationCompPct: number;
}

export interface SubscriptionCreditConfig {
  tier: string;
  label: string;
  monthlyCredits: number;
  rolloverAllowed: boolean;
  includesPersonalManager: boolean;
  monthlyPriceNgn: number;
}

export interface PlatformPricingConfig {
  modules: ModulePricingConfig[];
  cancellationPolicy: CancellationPolicyConfig;
  subscriptionTiers: SubscriptionCreditConfig[];
  creditUnitPriceNgn: number;
  updatedAt: string;
}

const DEFAULT_PRICING_CONFIG: PlatformPricingConfig = {
  creditUnitPriceNgn: 1000,
  modules: [
    { moduleType: "PROPERTY_OVERSITE", label: "Property Oversite", clientCredits: 15, baseCostNgn: 15000, agentPayoutNgn: 10500, defaultTurnaroundHours: 48 },
    { moduleType: "PROJECT_WATCH", label: "Project Watch", clientCredits: 45, baseCostNgn: 45000, agentPayoutNgn: 31500, defaultTurnaroundHours: 72 },
    { moduleType: "DUE_DILIGENCE", label: "Due Diligence", clientCredits: 50, baseCostNgn: 50000, agentPayoutNgn: 35000, defaultTurnaroundHours: 72 },
    { moduleType: "QUICK_ERRANDS", label: "Quick Errands", clientCredits: 12, baseCostNgn: 12000, agentPayoutNgn: 8400, defaultTurnaroundHours: 24 },
    { moduleType: "LEGAL_ADVISORY", label: "Legal Advisory", clientCredits: 60, baseCostNgn: 60000, agentPayoutNgn: 42000, defaultTurnaroundHours: 72 },
    { moduleType: "LAW_ENFORCEMENT", label: "Law Enforcement Liaison", clientCredits: 40, baseCostNgn: 40000, agentPayoutNgn: 28000, defaultTurnaroundHours: 48 },
    { moduleType: "VULNERABILITY_TEST", label: "Vulnerability Test", clientCredits: 35, baseCostNgn: 35000, agentPayoutNgn: 24500, defaultTurnaroundHours: 48 },
  ],
  cancellationPolicy: {
    fullRefundWindowHours: 2,
    inProgressRefundPct: 50,
    agentMobilizationCompPct: 35,
  },
  subscriptionTiers: [
    { tier: "BASIC", label: "Basic", monthlyCredits: 15, rolloverAllowed: false, includesPersonalManager: false, monthlyPriceNgn: 15000 },
    { tier: "PRO", label: "Pro", monthlyCredits: 50, rolloverAllowed: false, includesPersonalManager: true, monthlyPriceNgn: 45000 },
    { tier: "ENTERPRISE", label: "Enterprise", monthlyCredits: 150, rolloverAllowed: false, includesPersonalManager: true, monthlyPriceNgn: 120000 },
  ],
  updatedAt: new Date().toISOString(),
};

async function getConfigHostUser(db: any) {
  const [admin] = await db
    .select({ id: users.id, accreditationDocuments: users.accreditationDocuments })
    .from(users)
    .where(eq(users.role, "SUPER_ADMIN"))
    .limit(1);
  return admin || null;
}

export const GET = withAuth(
  async () => {
    try {
      const db = await getDbReady();
      const host = await getConfigHostUser(db);
      const saved = (host?.accreditationDocuments as Record<string, any>)?.platformPricingConfig;
      const config: PlatformPricingConfig = saved
        ? { ...DEFAULT_PRICING_CONFIG, ...saved }
        : DEFAULT_PRICING_CONFIG;

      return NextResponse.json<ApiResponse<PlatformPricingConfig>>({
        success: true,
        data: config,
      });
    } catch (error) {
      return NextResponse.json(
        { success: false, error: { code: "INTERNAL_ERROR", message: (error as Error).message } },
        { status: 500 }
      );
    }
  },
  { roles: ["ADMIN", "SUPER_ADMIN"] }
);

export const PATCH = withAuth(
  async (req: NextRequest) => {
    try {
      const body = await req.json();
      const db = await getDbReady();
      const host = await getConfigHostUser(db);
      if (!host) {
        return NextResponse.json(
          { success: false, error: { code: "NOT_FOUND", message: "Platform config host not found." } },
          { status: 404 }
        );
      }

      const docs = (host.accreditationDocuments as Record<string, any>) || {};
      const nextConfig: PlatformPricingConfig = {
        ...DEFAULT_PRICING_CONFIG,
        ...(docs.platformPricingConfig || {}),
        ...(body.modules ? { modules: body.modules } : {}),
        ...(body.cancellationPolicy ? { cancellationPolicy: body.cancellationPolicy } : {}),
        ...(body.subscriptionTiers ? { subscriptionTiers: body.subscriptionTiers } : {}),
        ...(body.creditUnitPriceNgn !== undefined
          ? { creditUnitPriceNgn: Number(body.creditUnitPriceNgn) }
          : {}),
        updatedAt: new Date().toISOString(),
      };

      await db
        .update(users)
        .set({
          accreditationDocuments: {
            ...docs,
            platformPricingConfig: nextConfig,
          },
          updatedAt: new Date(),
        })
        .where(eq(users.id, host.id));

      return NextResponse.json<ApiResponse<PlatformPricingConfig>>({
        success: true,
        data: nextConfig,
        message: "Platform pricing, credit rules & cancellation policy saved.",
      });
    } catch (error) {
      return NextResponse.json(
        { success: false, error: { code: "INTERNAL_ERROR", message: (error as Error).message } },
        { status: 500 }
      );
    }
  },
  { roles: ["ADMIN", "SUPER_ADMIN"] }
);
