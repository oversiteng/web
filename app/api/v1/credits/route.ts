import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { ApiResponse } from "@/lib/types/api";
import { getOrCreateCreditWallet } from "@/lib/services/creditLedgerService";

// GET /api/v1/credits — Retrieve user's Subscription & Dual-Pool Credit Ledger
export const GET = withAuth(async (req: NextRequest, { user }) => {
  try {
    const targetUserId =
      ["ADMIN", "SUPER_ADMIN"].includes(user.role) &&
      req.nextUrl.searchParams.get("userId")
        ? String(req.nextUrl.searchParams.get("userId"))
        : user.sub;

    const wallet = await getOrCreateCreditWallet(targetUserId);
    return NextResponse.json<ApiResponse<typeof wallet>>({
      success: true,
      data: wallet,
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
});
