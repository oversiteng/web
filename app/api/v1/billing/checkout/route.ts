import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import {
  getPlatformPricingConfig,
  computeDerivedPricing,
} from "@/lib/services/pricingConfigService";
import {
  getOrCreateCreditWallet,
  normalizeTierKey,
} from "@/lib/services/creditLedgerService";

export const runtime = "nodejs";

const PAYSTACK_BASE = "https://api.paystack.co";

/**
 * POST /api/v1/billing/checkout
 * Initializes a real Paystack transaction for either:
 *  - { kind: "SUBSCRIPTION", tier: "BASIC" | "STANDARD" | "PREMIUM" }
 *  - { kind: "CREDIT_PACK", packId: "PACK_50" | ... }
 */
export const POST = withAuth(async (req: NextRequest, { user }) => {
  try {
    const body = await req.json().catch(() => ({}));
    const kind = String(body.kind || "").toUpperCase();

    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "GATEWAY_NOT_CONFIGURED",
            message:
              "Paystack secret key is not configured. Add PAYSTACK_SECRET_KEY to your environment variables.",
          },
        },
        { status: 503 }
      );
    }

    const config = await getPlatformPricingConfig();
    const derived = computeDerivedPricing(config);

    let amountNgn = 0;
    let label = "";
    let metadata: Record<string, any> = {
      userId: user.sub,
      kind,
    };

    if (kind === "SUBSCRIPTION") {
      const tierKey = normalizeTierKey(String(body.tier || "").replace(/^plan-/i, ""));
      if (!["BASIC", "STANDARD", "PREMIUM"].includes(tierKey)) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Invalid subscription tier. Must be BASIC, STANDARD, or PREMIUM.",
            },
          },
          { status: 400 }
        );
      }
      const tierInfo = derived.tiers.find((t) => t.tier === tierKey);
      if (!tierInfo || tierInfo.yearlyPriceNgn <= 0) {
        return NextResponse.json(
          {
            success: false,
            error: { code: "NOT_FOUND", message: "Selected yearly plan not found." },
          },
          { status: 404 }
        );
      }
      amountNgn = tierInfo.yearlyPriceNgn;
      label = `${tierInfo.label} Yearly Plan`;
      metadata = {
        ...metadata,
        tier: tierKey,
        includedCredits: tierInfo.includedCredits,
      };
    } else if (kind === "CREDIT_PACK") {
      const rawPackId = String(body.packId || "").trim();
      const pack = derived.packs.find(
        (p) => p.id.toUpperCase() === rawPackId.toUpperCase()
      );
      if (!pack) {
        return NextResponse.json(
          {
            success: false,
            error: { code: "VALIDATION_ERROR", message: `Unknown credit pack "${rawPackId}".` },
          },
          { status: 400 }
        );
      }
      const wallet = await getOrCreateCreditWallet(user.sub);
      const userTier = normalizeTierKey(wallet.tier);
      const discountedPrice =
        pack.pricesByTier?.[userTier] ?? pack.basePriceNgn;
      amountNgn = Math.round(Number(discountedPrice));
      label = `${pack.label} (${pack.credits} Credits)`;
      metadata = {
        ...metadata,
        packId: pack.id,
        credits: pack.credits,
        userTier,
      };
    } else if (kind === "ADD_CARD") {
      // Paystack tokenization charge (₦50 verification hold, credited as 0 plan charge)
      amountNgn = 50;
      label = "Save Card Verification";
      metadata = {
        ...metadata,
        kind: "ADD_CARD",
      };
    } else {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: 'kind must be "SUBSCRIPTION" or "CREDIT_PACK".',
          },
        },
        { status: 400 }
      );
    }

    const prefix = kind === "SUBSCRIPTION" ? "OVS_SUB" : "OVS_PACK";
    const reference = `${prefix}_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 7)
      .toUpperCase()}`;

    metadata.amountNgn = amountNgn;

    const fwdHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
    const fwdProto = req.headers.get("x-forwarded-proto") || "https";
    const isInternalHost =
      !fwdHost || fwdHost.startsWith("0.0.0.0") || fwdHost.startsWith("127.0.0.1");
    const origin =
      process.env.NEXT_PUBLIC_APP_URL ||
      (!isInternalHost ? `${fwdProto}://${fwdHost}` : "https://dev.oversite.ng");
    const callbackUrl = `${origin.replace(/\/$/, "")}/billing/plans?payment=verify&reference=${reference}`;

    const paystackRes = await fetch(`${PAYSTACK_BASE}/transaction/initialize`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: user.email,
        amount: Math.round(amountNgn * 100), // NGN -> kobo
        reference,
        currency: "NGN",
        callback_url: callbackUrl,
        metadata,
      }),
    });

    const paystackData = await paystackRes.json();
    if (!paystackRes.ok || !paystackData.status || !paystackData.data?.authorization_url) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "GATEWAY_ERROR",
            message: paystackData?.message || "Paystack checkout initialization failed.",
          },
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        reference,
        authorizationUrl: paystackData.data.authorization_url,
        accessCode: paystackData.data.access_code,
        amountNgn,
        label,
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
});
