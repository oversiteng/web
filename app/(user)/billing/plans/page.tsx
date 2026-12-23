"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, BadgeCheck, Check, Loader2, Sparkles, Package, CreditCard, Plus, X, Trash2 } from "lucide-react";

interface SavedCard {
  id: string;
  brand: string;
  last4: string;
  expiryMonth: string;
  expiryYear: string;
  bank?: string | null;
  cardType?: string;
  isDefault: boolean;
}

interface PendingPurchase {
  kind: "SUBSCRIPTION" | "CREDIT_PACK";
  tier?: string;
  packId?: string;
  label: string;
  amountNgn: number;
}

interface TierPlan {
  tier: "FREE" | "BASIC" | "STANDARD" | "PREMIUM";
  label: string;
  tagline: string;
  yearlyPriceNgn: number;
  yearlyPriceUsd: number;
  platformFeeNgn: number;
  includedCredits: number;
  includedCreditsValueNgn: number;
  topUpDiscountPct: number;
  vulnTestDiscountPct: number;
  maxListedProperties: number;
  assignSlaHours: number;
  includesPersonalManager: boolean;
  reportingSummary: string;
  accountManagerLabel: string;
}

interface CreditPack {
  id: string;
  label: string;
  credits: number;
  validityMonths: number;
  basePriceNgn: number;
  pricesByTier: Record<string, number>;
}

function PlansPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [currentTier, setCurrentTier] = useState<string>("FREE");
  const [tiers, setTiers] = useState<TierPlan[]>([]);
  const [packs, setPacks] = useState<CreditPack[]>([]);
  const [savedCards, setSavedCards] = useState<SavedCard[]>([]);
  const [selectedCardId, setSelectedCardId] = useState<string>("");
  const [pendingPurchase, setPendingPurchase] = useState<PendingPurchase | null>(null);
  const [chargingCard, setChargingCard] = useState(false);
  const [addingCard, setAddingCard] = useState(false);
  const [deletingCardId, setDeletingCardId] = useState<string | null>(null);
  const [creditValueNgn, setCreditValueNgn] = useState<number>(500);
  const [loading, setLoading] = useState(true);
  const [upgradingTier, setUpgradingTier] = useState<string | null>(null);
  const [buyingPackId, setBuyingPackId] = useState<string | null>(null);
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4500);
  };

  const loadPlansAndWallet = async () => {
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const [pricingRes, creditsRes, cardsRes] = await Promise.all([
        fetch("/api/v1/pricing/config"),
        fetch("/api/v1/credits", { credentials: "include", headers }),
        fetch("/api/v1/billing/cards", { credentials: "include", headers }),
      ]);

      if (pricingRes.ok) {
        const pJson = await pricingRes.json();
        if (pJson.success && pJson.data) {
          setTiers((pJson.data.tiers || []).filter((t: TierPlan) => t.tier !== "FREE"));
          setPacks(pJson.data.packs || []);
          if (pJson.data.creditValueNgn) setCreditValueNgn(pJson.data.creditValueNgn);
        }
      }

      if (creditsRes.ok) {
        const cJson = await creditsRes.json();
        if (cJson.success && cJson.data?.tier) {
          setCurrentTier(String(cJson.data.tier).toUpperCase());
        }
      }

      if (cardsRes.ok) {
        const kJson = await cardsRes.json();
        if (kJson.success && Array.isArray(kJson.data)) {
          setSavedCards(kJson.data);
          if (kJson.data.length > 0) {
            setSelectedCardId((prev) => prev || kJson.data[0].id);
          }
        }
      }
    } catch (err) {
      console.error("Failed to load plans:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlansAndWallet();
  }, []);

  // Verify returning Paystack payment callback (?reference=... / ?trxref=...)
  useEffect(() => {
    const ref =
      searchParams.get("reference") ||
      searchParams.get("trxref") ||
      searchParams.get("ref");
    if (!ref) return;

    let active = true;
    const verifyPay = async () => {
      setVerifyingPayment(true);
      try {
        const token =
          typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const res = await fetch("/api/v1/billing/verify", {
          method: "POST",
          credentials: "include",
          headers,
          body: JSON.stringify({ reference: ref }),
        });
        const json = await res.json();
        if (!active) return;
        if (res.ok && json.success) {
          showToast(json.message || "Payment verified and applied!");
          await loadPlansAndWallet();
          router.replace("/billing/plans");
        } else {
          showToast(json?.error?.message || "Payment could not be verified.");
        }
      } catch {
        if (active) showToast("Could not verify payment right now.");
      } finally {
        if (active) setVerifyingPayment(false);
      }
    };
    verifyPay();
    return () => {
      active = false;
    };
  }, [searchParams]);

  const handleAddCard = async () => {
    setAddingCard(true);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/v1/billing/checkout", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ kind: "ADD_CARD" }),
      });

      const json = await res.json();
      if (res.ok && json.success && json.data?.authorizationUrl) {
        window.location.href = json.data.authorizationUrl;
        return;
      }
      showToast(json?.error?.message || "Could not start card verification.");
    } catch {
      showToast("Network error. Please try again.");
    } finally {
      setAddingCard(false);
    }
  };

  const handleFirstTimeCheckout = async () => {
    if (!pendingPurchase) return;
    setAddingCard(true);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/v1/billing/checkout", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          kind: pendingPurchase.kind,
          tier: pendingPurchase.tier,
          packId: pendingPurchase.packId,
        }),
      });

      const json = await res.json();
      if (res.ok && json.success && json.data?.authorizationUrl) {
        window.location.href = json.data.authorizationUrl;
        return;
      }
      showToast(json?.error?.message || "Could not start Paystack checkout.");
    } catch {
      showToast("Network error. Please try again.");
    } finally {
      setAddingCard(false);
    }
  };

  const handleDeleteCard = async (cardId: string) => {
    setDeletingCardId(cardId);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(
        `/api/v1/billing/cards?cardId=${encodeURIComponent(cardId)}`,
        {
          method: "DELETE",
          credentials: "include",
          headers,
        }
      );
      const json = await res.json();
      if (res.ok && json.success) {
        const nextCards = savedCards.filter((c) => c.id !== cardId);
        setSavedCards(nextCards);
        if (selectedCardId === cardId) {
          setSelectedCardId(nextCards[0]?.id || "");
        }
        showToast(json.message || "Card removed.");
      } else {
        showToast(json?.error?.message || "Could not remove card.");
      }
    } catch {
      showToast("Network error. Please try again.");
    } finally {
      setDeletingCardId(null);
    }
  };

  const handleConfirmChargeCard = async () => {
    if (!pendingPurchase || !selectedCardId) return;
    setChargingCard(true);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/v1/billing/charge-card", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          cardId: selectedCardId,
          kind: pendingPurchase.kind,
          tier: pendingPurchase.tier,
          packId: pendingPurchase.packId,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(json.message || "Payment successful!");
        setPendingPurchase(null);
        await loadPlansAndWallet();
      } else {
        showToast(json?.error?.message || "Card charge failed. Please try another card.");
      }
    } catch {
      showToast("Network error. Please try again.");
    } finally {
      setChargingCard(false);
    }
  };

  const handleUpgrade = async (tier: string) => {
    const plan = tiers.find((t) => t.tier === tier);
    if (!plan) return;
    setUpgradingTier(tier);
    setPendingPurchase({
      kind: "SUBSCRIPTION",
      tier,
      label: `${plan.label} Yearly Plan`,
      amountNgn: plan.yearlyPriceNgn,
    });
    setUpgradingTier(null);
  };

  const handleBuyPack = async (packId: string) => {
    const pack = packs.find((p) => p.id === packId);
    if (!pack) return;
    setBuyingPackId(packId);
    const userPrice = pack.pricesByTier?.[currentTier] ?? pack.basePriceNgn;
    setPendingPurchase({
      kind: "CREDIT_PACK",
      packId,
      label: `${pack.label} (${pack.credits} Credits)`,
      amountNgn: userPrice,
    });
    setBuyingPackId(null);
  };

  return (
    <div className="relative w-full max-w-2xl mx-auto text-[var(--text-heading)] pb-16 select-none">
      {toastMessage && (
        <div className="fixed top-4 left-4 right-4 z-50 flex justify-center pointer-events-none">
          <div className="w-full max-w-sm bg-[var(--bg-card)] text-[var(--text-heading)] px-4 py-3 rounded-2xl shadow-2xl border border-[var(--border-color)] flex items-center gap-3 backdrop-blur-md">
            <div className="w-5 h-5 rounded-full bg-[var(--primary-light)] flex items-center justify-center shrink-0">
              <Check className="w-3.5 h-3.5 text-[var(--primary)] stroke-[3]" />
            </div>
            <span className="text-[13px] font-medium truncate">{toastMessage}</span>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="relative flex items-center justify-center py-3 mb-6">
        <button
          type="button"
          onClick={() => {
            if (window.history.length > 1) router.back();
            else router.push("/billing");
          }}
          aria-label="Go back"
          className="absolute left-0 w-9 h-9 flex items-center justify-center text-[var(--text-heading)] hover:opacity-75 cursor-pointer -ml-1"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <h1 className="text-[17px] sm:text-[18px] font-bold text-[var(--text-heading)]">
          Yearly Plans &amp; Credit Packs
        </h1>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" />
        </div>
      ) : (
        <div className="space-y-8">
          {/* Saved Card Bar */}
          <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center shrink-0">
                <CreditCard className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                {savedCards.length > 0 ? (
                  <>
                    <p className="text-xs font-bold text-[var(--text-heading)] truncate">
                      {savedCards[0].brand} •••• {savedCards[0].last4}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Saved card · Exp {savedCards[0].expiryMonth}/{savedCards[0].expiryYear}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-xs font-bold text-[var(--text-heading)]">
                      No payment card saved yet
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Add a card once to subscribe or buy Credit Packs in one tap.
                    </p>
                  </>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {savedCards.length > 0 && (
                <button
                  type="button"
                  disabled={deletingCardId === savedCards[0].id}
                  onClick={() => handleDeleteCard(savedCards[0].id)}
                  title="Remove saved card"
                  aria-label="Remove saved card"
                  className="p-2 rounded-full bg-red-500/10 hover:bg-red-500/20 text-red-500 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                disabled={addingCard}
                onClick={handleAddCard}
                className="px-3.5 py-2 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{addingCard ? "Opening Paystack..." : savedCards.length > 0 ? "Add Card" : "Add Card Now"}</span>
              </button>
            </div>
          </div>

          {/* Yearly Subscription Plans */}
          <div className="space-y-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Annual Plans
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                1 credit = ₦{creditValueNgn.toLocaleString()}. Annual plans include credits, property monitoring slots, faster agent assignment, and discounts on top-up packs.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4">
              {tiers.map((plan) => {
                const isCurrent = currentTier === plan.tier;
                const isPremium = plan.tier === "PREMIUM";
                return (
                  <div
                    key={plan.tier}
                    className={`rounded-3xl p-5 border transition-all bg-[var(--bg-card)] ${
                      isPremium
                        ? "border-[var(--primary)] shadow-md"
                        : "border-[var(--border-color)]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div>
                        <span className="text-base font-bold text-[var(--text-heading)]">
                          {plan.label} Plan
                        </span>
                        <p className="text-xs text-[var(--text-muted)] mt-0.5">
                          {plan.tagline}
                        </p>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-[var(--primary)]/10 text-[var(--primary)] text-[11px] font-bold shrink-0">
                        {isCurrent ? "Current Plan" : `${plan.includedCredits} Credits / yr`}
                      </span>
                    </div>

                    <div className="flex items-baseline gap-1.5 my-3">
                      <span className="text-2xl font-bold text-[var(--text-heading)]">
                        ₦{plan.yearlyPriceNgn.toLocaleString()}
                      </span>
                      <span className="text-xs text-[var(--text-muted)]">/ year</span>
                    </div>

                    <div className="space-y-2 text-xs text-[var(--text-heading)] mb-5">
                      <div className="flex items-center gap-2">
                        <BadgeCheck className="w-4 h-4 text-[var(--primary)] shrink-0" />
                        <span>
                          <strong>{plan.includedCredits} included annual credits</strong> for all Oversite services
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <BadgeCheck className="w-4 h-4 text-[var(--primary)] shrink-0" />
                        <span>
                          Up to <strong>{plan.maxListedProperties} listed {plan.maxListedProperties === 1 ? "property" : "properties"}</strong> · Agent assigned within <strong>{plan.assignSlaHours}h</strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <BadgeCheck className="w-4 h-4 text-[var(--primary)] shrink-0" />
                        <span>
                          <strong>{plan.topUpDiscountPct}% off</strong> all Credit Pack top-ups
                          {plan.vulnTestDiscountPct > 0
                            ? ` + ${plan.vulnTestDiscountPct}% off Vulnerability Tests`
                            : ""}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <BadgeCheck className="w-4 h-4 text-[var(--primary)] shrink-0" />
                        <span>
                          {plan.accountManagerLabel} · {plan.reportingSummary}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isCurrent || upgradingTier === plan.tier}
                      onClick={() => handleUpgrade(plan.tier)}
                      className={`w-full py-3 rounded-full text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                        isCurrent
                          ? "bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-[var(--border-color)]"
                          : "bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white shadow-xs"
                      }`}
                    >
                      {upgradingTier === plan.tier
                        ? "Redirecting to Paystack..."
                        : isCurrent
                          ? "Active Yearly Plan"
                          : `Pay ₦${plan.yearlyPriceNgn.toLocaleString()}/yr with Paystack`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Prepaid Credit Packs */}
          {packs.length > 0 && (
            <div className="space-y-3 pt-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)] flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5" />
                  Prepaid Credit Packs (12-Month Validity)
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Your {currentTier} plan discount is applied automatically on every top-up pack.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {packs.map((pack) => {
                  const userPrice = pack.pricesByTier?.[currentTier] ?? pack.basePriceNgn;
                  const saved = Math.max(0, pack.basePriceNgn - userPrice);
                  return (
                    <div
                      key={pack.id}
                      className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-4 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-[var(--text-heading)]">
                            {pack.label}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[var(--primary)]/10 text-[var(--primary)] text-[11px] font-bold">
                            {pack.credits} Credits
                          </span>
                        </div>
                        <div className="flex items-baseline gap-2 mt-2">
                          <span className="text-xl font-bold text-[var(--text-heading)]">
                            ₦{userPrice.toLocaleString()}
                          </span>
                          {saved > 0 && (
                            <span className="text-xs text-[var(--text-muted)] line-through">
                              ₦{pack.basePriceNgn.toLocaleString()}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          Valid {pack.validityMonths} months · No recurring fee
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={buyingPackId === pack.id || verifyingPayment}
                        onClick={() => handleBuyPack(pack.id)}
                        className="w-full py-2.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                      >
                        {buyingPackId === pack.id
                          ? "Redirecting to Paystack..."
                          : `Buy Pack — ₦${userPrice.toLocaleString()}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Confirm Payment / Add Card Required Modal */}
      {pendingPurchase && (
        <div
          className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !chargingCard && !addingCard && setPendingPurchase(null)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--bg-card)] border border-[var(--border-color)] p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--text-heading)]">
                {savedCards.length > 0 ? "Confirm Card Payment" : "Pay & Save Card"}
              </h3>
              <button
                type="button"
                onClick={() => setPendingPurchase(null)}
                className="w-8 h-8 rounded-full bg-[var(--bg-secondary)] flex items-center justify-center text-[var(--text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-color)] p-4 flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--text-heading)]">
                {pendingPurchase.label}
              </span>
              <span className="text-base font-bold text-[var(--primary)]">
                ₦{pendingPurchase.amountNgn.toLocaleString()}
              </span>
            </div>

            {savedCards.length === 0 ? (
              <div className="space-y-4">
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  Enter your card once on Paystack to complete this payment. Your card will be saved securely for faster one-tap renewals and top-ups.
                </p>
                <button
                  type="button"
                  disabled={addingCard}
                  onClick={handleFirstTimeCheckout}
                  className="w-full py-3.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                >
                  {addingCard
                    ? "Redirecting to Paystack..."
                    : `Pay ₦${pendingPurchase.amountNgn.toLocaleString()} with Paystack`}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Select Saved Card
                </p>
                <div className="space-y-2">
                  {savedCards.map((c) => {
                    const selected = selectedCardId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCardId(c.id)}
                        className={`w-full p-3.5 rounded-xl border flex items-center justify-between text-left text-xs cursor-pointer transition-all ${
                          selected
                            ? "border-[var(--primary)] bg-[var(--primary)]/10"
                            : "border-[var(--border-color)] bg-[var(--bg-secondary)]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <CreditCard className="w-4 h-4 text-[var(--primary)]" />
                          <div>
                            <p className="font-bold text-[var(--text-heading)]">
                              {c.brand} •••• {c.last4}
                            </p>
                            <p className="text-[10.5px] text-[var(--text-muted)]">
                              Exp {c.expiryMonth}/{c.expiryYear}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {selected && <Check className="w-4 h-4 text-[var(--primary)]" />}
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCard(c.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.stopPropagation();
                                handleDeleteCard(c.id);
                              }
                            }}
                            title="Remove card"
                            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleAddCard}
                  disabled={addingCard}
                  className="text-xs font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{addingCard ? "Opening Paystack..." : "Use a different card"}</span>
                </button>

                <button
                  type="button"
                  disabled={chargingCard || !selectedCardId}
                  onClick={handleConfirmChargeCard}
                  className="w-full py-3.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                >
                  {chargingCard
                    ? "Charging saved card..."
                    : `Pay ₦${pendingPurchase.amountNgn.toLocaleString()} Now`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function PlansPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" />
        </div>
      }
    >
      <PlansPageContent />
    </Suspense>
  );
}
