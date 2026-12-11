import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import {
  getPlatformPricingConfig,
  savePlatformPricingConfig,
  computeDerivedPricing,
  ensureOversiteHouseAgent,
} from "@/lib/services/pricingConfigService";

export const runtime = "nodejs";

export const GET = withAuth(
  async () => {
    try {
      const [config, houseAgent] = await Promise.all([
        getPlatformPricingConfig(),
        ensureOversiteHouseAgent(),
      ]);
      const derived = computeDerivedPricing(config);

      return NextResponse.json({
        success: true,
        data: {
          ...derived,
          houseAgent,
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
  },
  { roles: ["ADMIN", "SUPER_ADMIN"] }
);

export const PATCH = withAuth(
  async (req: NextRequest) => {
    try {
      const body = await req.json();
      const derived = await savePlatformPricingConfig(body);

      return NextResponse.json({
        success: true,
        data: derived,
        message:
          "Parametric pricing model saved — all plans, packs, module credits, agent payouts & treasury splits recalculated live.",
      });
    } catch (error) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: (error as Error).message,
          },
        },
        { status: 400 }
      );
    }
  },
  { roles: ["ADMIN", "SUPER_ADMIN"] }
);
