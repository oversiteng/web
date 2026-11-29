import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse } from "@/lib/types/api";
import { topUpCredits, activateSubscription } from "@/lib/services/creditLedgerService";

// POST /api/v1/credits/topup — Admin credit adjustment / verified top-up or subscription activation
export const POST = withAuth(
  async (req: NextRequest) => {
    try {
      const body = await req.json();
      const { userId, amount, reference, note, activateTier } = body;

      if (!userId) {
        return NextResponse.json(
          { success: false, error: { code: "VALIDATION_ERROR", message: "userId is required." } },
          { status: 400 }
        );
      }

      if (activateTier && ["FREE", "BASIC", "PRO", "ENTERPRISE"].includes(activateTier)) {
        const wallet = await activateSubscription({
          userId: String(userId),
          tier: activateTier,
        });
        return NextResponse.json<ApiResponse<typeof wallet>>({
          success: true,
          data: wallet,
          message: `Activated ${activateTier} subscription and granted monthly credits.`,
        });
      }

      const numAmount = Number(amount);
      if (!Number.isFinite(numAmount) || numAmount <= 0) {
        return NextResponse.json(
          { success: false, error: { code: "VALIDATION_ERROR", message: "Positive credit amount is required." } },
          { status: 400 }
        );
      }

      const result = await topUpCredits({
        userId: String(userId),
        amount: Math.round(numAmount),
        reference: reference || `OVS-TOPUP-${Date.now()}`,
        note: note || "Top-up credits acquired.",
        entryType: "TOP_UP_PURCHASE",
      });

      return NextResponse.json<ApiResponse<typeof result>>({
        success: true,
        data: result,
        message: `Added ${Math.round(numAmount)} top-up credits.`,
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
