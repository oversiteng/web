import { getDbReady } from "@/lib/db/client";
import { users, agentProfiles, agentWallets } from "@/db/schema";
import { eq, ilike } from "drizzle-orm";
import crypto from "crypto";
import {
  DEFAULT_PARAMETRIC_PRICING_CONFIG,
  ParametricPricingConfig,
  computeDerivedPricing,
} from "@/lib/services/pricingCalculator";
import {
  calculateTaskPricing,
  PricingCalculationInput,
  PricingBreakdown,
} from "@/lib/services/pricing";

export {
  DEFAULT_PARAMETRIC_PRICING_CONFIG,
  computeDerivedPricing,
  calculateTaskCredits,
} from "@/lib/services/pricingCalculator";
export type { ParametricPricingConfig } from "@/lib/services/pricingCalculator";

async function getConfigHostUser(db: any) {
  const [admin] = await db
    .select({ id: users.id, accreditationDocuments: users.accreditationDocuments })
    .from(users)
    .where(eq(users.role, "SUPER_ADMIN"))
    .limit(1);
  return admin || null;
}

/**
 * Loads the live parametric pricing config from PostgreSQL, merged safely with V3 defaults.
 * Legacy v1/v2 configs (without `version >= 3`) smoothly upgrade to V3 defaults.
 */
export async function getPlatformPricingConfig(): Promise<ParametricPricingConfig> {
  try {
    const db = await getDbReady();
    const host = await getConfigHostUser(db);
    const saved = (host?.accreditationDocuments as Record<string, any>)
      ?.platformPricingConfigV3;

    if (!saved || typeof saved !== "object") {
      return { ...DEFAULT_PARAMETRIC_PRICING_CONFIG };
    }

    return {
      ...DEFAULT_PARAMETRIC_PRICING_CONFIG,
      ...saved,
      version: 3,
      modules:
        Array.isArray(saved.modules) && saved.modules.length > 0
          ? saved.modules
          : DEFAULT_PARAMETRIC_PRICING_CONFIG.modules,
      tiers:
        Array.isArray(saved.tiers) && saved.tiers.length > 0
          ? saved.tiers
          : DEFAULT_PARAMETRIC_PRICING_CONFIG.tiers,
      packs:
        Array.isArray(saved.packs) && saved.packs.length > 0
          ? saved.packs
          : DEFAULT_PARAMETRIC_PRICING_CONFIG.packs,
      cancellationPolicy: {
        ...DEFAULT_PARAMETRIC_PRICING_CONFIG.cancellationPolicy,
        ...(saved.cancellationPolicy || {}),
      },
      treasurySplit: {
        ...DEFAULT_PARAMETRIC_PRICING_CONFIG.treasurySplit,
        ...(saved.treasurySplit || {}),
      },
    };
  } catch (err) {
    console.error("[pricingConfigService] Failed to load config, using defaults:", err);
    return { ...DEFAULT_PARAMETRIC_PRICING_CONFIG };
  }
}

/**
 * Persists updated parametric pricing config to PostgreSQL and returns derived calculations.
 */
export async function savePlatformPricingConfig(
  patch: Partial<ParametricPricingConfig>
): Promise<ReturnType<typeof computeDerivedPricing>> {
  const db = await getDbReady();
  const host = await getConfigHostUser(db);
  if (!host) {
    throw new Error("Platform SUPER_ADMIN config host not found.");
  }

  const current = await getPlatformPricingConfig();
  const nextConfig: ParametricPricingConfig = {
    ...current,
    ...patch,
    version: 3,
    cancellationPolicy: {
      ...current.cancellationPolicy,
      ...(patch.cancellationPolicy || {}),
    },
    treasurySplit: {
      ...current.treasurySplit,
      ...(patch.treasurySplit || {}),
    },
    updatedAt: new Date().toISOString(),
  };

  // Validate treasury split sums to 100%
  const splitSum =
    Number(nextConfig.treasurySplit.infraReservePct || 0) +
    Number(nextConfig.treasurySplit.oversightStaffPct || 0) +
    Number(nextConfig.treasurySplit.netProfitPct || 0);
  if (Math.abs(splitSum - 100) > 0.01) {
    throw new Error(
      `Treasury 4-bucket margin split must sum to 100% (currently ${splitSum}%).`
    );
  }

  const docs = (host.accreditationDocuments as Record<string, any>) || {};
  await db
    .update(users)
    .set({
      accreditationDocuments: {
        ...docs,
        platformPricingConfigV3: nextConfig,
      },
      updatedAt: new Date(),
    })
    .where(eq(users.id, host.id));

  return computeDerivedPricing(nextConfig);
}

/**
 * Ensures the single official company-owned "Oversite Operations" House Account exists.
 * Internal salaried staff do NOT have individual agent accounts; Admin assigns all
 * internal-staff tasks to this single house account (`isHouseAccount = true`).
 */
export async function ensureOversiteHouseAgent(): Promise<{
  userId: string;
  name: string;
  email: string;
  isHouseAccount: true;
}> {
  const db = await getDbReady();
  const HOUSE_EMAIL = "ops-agent@oversite.ng";

  // 1. Check by agentProfiles.isHouseAccount = true
  const existingProfile = await db
    .select({
      userId: agentProfiles.userId,
      name: users.name,
      email: users.email,
    })
    .from(agentProfiles)
    .innerJoin(users, eq(agentProfiles.userId, users.id))
    .where(eq(agentProfiles.isHouseAccount, true))
    .limit(1);

  if (existingProfile.length > 0) {
    return {
      userId: existingProfile[0].userId,
      name: existingProfile[0].name || "Oversite Operations",
      email: existingProfile[0].email,
      isHouseAccount: true,
    };
  }

  // 2. Check by email or create new house account
  let [houseUser] = await db
    .select()
    .from(users)
    .where(ilike(users.email, HOUSE_EMAIL))
    .limit(1);

  if (!houseUser) {
    const randomHash = crypto.randomBytes(32).toString("hex");
    [houseUser] = await db
      .insert(users)
      .values({
        email: HOUSE_EMAIL,
        passwordHash: `$house$${randomHash}`,
        name: "Oversite Operations",
        role: "AGENT",
        kycStatus: "VERIFIED",
        isActive: true,
        accreditationDocuments: {
          isHouseAccount: true,
          emailVerified: true,
        },
      })
      .returning();
  }

  const [existingProf] = await db
    .select()
    .from(agentProfiles)
    .where(eq(agentProfiles.userId, houseUser.id))
    .limit(1);

  if (existingProf) {
    await db
      .update(agentProfiles)
      .set({ isHouseAccount: true, isAvailable: true, updatedAt: new Date() })
      .where(eq(agentProfiles.id, existingProf.id));
  } else {
    await db.insert(agentProfiles).values({
      userId: houseUser.id,
      tier: "TECHNICAL_SUPERVISOR",
      isAvailable: true,
      isHouseAccount: true,
      rating: "0.00",
    });
  }

  const [existingWallet] = await db
    .select()
    .from(agentWallets)
    .where(eq(agentWallets.agentId, houseUser.id))
    .limit(1);

  if (!existingWallet) {
    await db.insert(agentWallets).values({
      agentId: houseUser.id,
      balanceNgn: "0.00",
      totalEarnedNgn: "0.00",
    });
  }

  return {
    userId: houseUser.id,
    name: houseUser.name || "Oversite Operations",
    email: houseUser.email,
    isHouseAccount: true,
  };
}

/**
 * Resolves live V3 task pricing (creditsRequired, creditValueNgn, totalNgn, default agentPayoutNgn)
 * from the Admin-configurable `platform_pricing_config` table, combined with SLA turnaround math.
 * Nothing is hardcoded — changing any weight or payout % in `/admin/pricing` updates new tasks immediately.
 */
export async function resolveV3TaskPricing(
  input: Omit<PricingCalculationInput, "v3Override">
): Promise<PricingBreakdown & { creditsRequired: number; creditValueNgn: number; agentPayoutNgn: number }> {
  const config = await getPlatformPricingConfig();
  const derived = computeDerivedPricing(config);
  const mod =
    derived.modules.find((m) => m.moduleType === input.moduleType) ||
    derived.modules.find((m) => m.moduleType === "QUICK_ERRANDS") ||
    derived.modules[0];

  const creditsRequired = mod ? mod.clientCredits : 20;
  const creditValueNgn = config.creditValueNgn || 500;
  const agentPayoutNgn = mod
    ? mod.defaultAgentPayoutNgn
    : Math.round(creditsRequired * creditValueNgn * ((config.defaultAgentPayoutPct || 40) / 100));

  const quote = calculateTaskPricing({
    ...input,
    v3Override: {
      creditsRequired,
      creditValueNgn,
      agentPayoutNgn,
    },
  });

  return {
    ...quote,
    creditsRequired,
    creditValueNgn,
    agentPayoutNgn,
  };
}
