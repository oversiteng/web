import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse } from "@/lib/types/api";
import {
  topUpCredits,
  activateSubscription,
  normalizeTierKey,
} from "@/lib/services/creditLedgerService";
import {
  getPlatformPricingConfig,
  computeDerivedPricing,
} from "@/lib/services/pricingConfigService";

// POST /api/v1/credits/topup — Admin credit adjustment / verified pack purchase or yearly subscription activation
export const POST = withAuth(
  async (req: NextRequest) => {
    try {
      const body = await req.json();
      const { userId, amount, packId, reference, note, activateTier } = body;

      if (!userId) {
        return NextResponse.json(
          {
            success: false,
            error: { code: "VALIDATION_ERROR", message: "userId is required." },
          },
          { status: 400 }
        );
      }

      if (activateTier) {
        const tierKey = normalizeTierKey(String(activateTier));
        const wallet = await activateSubscription({
          userId: String(userId),
          tier: tierKey,
        });
        return NextResponse.json<ApiResponse<typeof wallet>>({
          success: true,
          data: wallet,
          message: `Activated ${tierKey} yearly subscription and granted ${wallet.annualCreditsAllowance} included credits.`,
        });
      }

      let creditsToAdd = Number(amount || 0);
      let resolvedNote = note || "Credit pack acquired.";

      if (packId) {
        const config = await getPlatformPricingConfig();
        const derived = computeDerivedPricing(config);
        const pack = derived.packs.find(
          (p) => p.id === String(packId).toUpperCase()
        );
        if (!pack) {
          return NextResponse.json(
            {
              success: false,
              error: {
                code: "VALIDATION_ERROR",
                message: `Unknown packId "${packId}".`,
              },
            },
            { status: 400 }
          );
        }
        creditsToAdd = pack.credits;
        resolvedNote = note || `Purchased ${pack.label} (${pack.credits} credits, 12-month validity).`;
      }

      if (!Number.isFinite(creditsToAdd) || creditsToAdd <= 0) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Positive credit amount or valid packId is required.",
            },
          },
          { status: 400 }
        );
      }

      const result = await topUpCredits({
        userId: String(userId),
        amount: Math.round(creditsToAdd),
        reference: reference || `OVS-TOPUP-${Date.now()}`,
        note: resolvedNote,
        entryType: "TOP_UP_PURCHASE",
      });

      return NextResponse.json<ApiResponse<typeof result>>({
        success: true,
        data: result,
        message: `Added ${Math.round(creditsToAdd)} pack credits.`,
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
