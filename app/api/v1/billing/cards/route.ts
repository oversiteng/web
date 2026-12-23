import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { getDbReady } from "@/lib/db/client";
import { userPaymentMethods } from "@/db/schema";
import { eq, desc, and } from "drizzle-orm";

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

/** DELETE /api/v1/billing/cards?cardId=... — Removes a saved Paystack card from the user's account */
export const DELETE = withAuth(async (req: NextRequest, { user }) => {
  try {
    let cardId = req.nextUrl.searchParams.get("cardId");
    if (!cardId) {
      const body = await req.json().catch(() => ({}));
      cardId = body?.cardId || null;
    }

    if (!cardId) {
      return NextResponse.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "cardId is required." },
        },
        { status: 400 }
      );
    }

    const db = await getDbReady();
    const deleted = await db
      .delete(userPaymentMethods)
      .where(
        and(eq(userPaymentMethods.id, cardId), eq(userPaymentMethods.userId, user.sub))
      )
      .returning({ id: userPaymentMethods.id, last4: userPaymentMethods.last4 });

    if (deleted.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: { code: "NOT_FOUND", message: "Saved card not found." },
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: deleted[0],
      message: `Card •••• ${deleted[0].last4} removed.`,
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
