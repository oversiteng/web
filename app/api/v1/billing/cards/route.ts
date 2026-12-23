import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { getDbReady } from "@/lib/db/client";
import { userPaymentMethods } from "@/db/schema";
import { eq, desc } from "drizzle-orm";

export const runtime = "nodejs";

/** GET /api/v1/billing/cards — Lists the authenticated user's saved Paystack cards (never exposes authorizationCode) */
export const GET = withAuth(async (_req: NextRequest, { user }) => {
  try {
    const db = await getDbReady();
    const cards = await db
      .select({
        id: userPaymentMethods.id,
        brand: userPaymentMethods.brand,
        last4: userPaymentMethods.last4,
        expiryMonth: userPaymentMethods.expiryMonth,
        expiryYear: userPaymentMethods.expiryYear,
        bank: userPaymentMethods.bank,
        cardType: userPaymentMethods.cardType,
        isDefault: userPaymentMethods.isDefault,
      })
      .from(userPaymentMethods)
      .where(eq(userPaymentMethods.userId, user.sub))
      .orderBy(desc(userPaymentMethods.isDefault), desc(userPaymentMethods.createdAt));

    return NextResponse.json({
      success: true,
      data: cards,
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
