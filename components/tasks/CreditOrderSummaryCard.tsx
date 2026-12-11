"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Coins, AlertCircle, Sparkles } from "lucide-react";

interface CreditOrderSummaryCardProps {
  moduleType: string;
  fallbackCredits: number;
  onCreditsLoaded?: (info: {
    creditsRequired: number;
    availableCredits: number;
    userTier: string;
  }) => void;
}

/**
 * 100% Credit-Only Client Checkout Summary Card:
 * Displays ONLY Oversite Credits (zero NGN cash on task checkout screens).
 * Fetches live module credit weights from /api/v1/pricing/config & user balance from /api/v1/credits.
 */
export function CreditOrderSummaryCard({
  moduleType,
  fallbackCredits,
  onCreditsLoaded,
}: CreditOrderSummaryCardProps) {
  const [creditsRequired, setCreditsRequired] = useState(fallbackCredits);
  const [baseCredits, setBaseCredits] = useState(fallbackCredits);
  const [availableCredits, setAvailableCredits] = useState<number | null>(null);
  const [userTier, setUserTier] = useState("FREE");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const token =
          typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const [pricingRes, walletRes] = await Promise.all([
          fetch("/api/v1/pricing/config"),
          fetch("/api/v1/credits", { credentials: "include", headers }),
        ]);

        let tier = "FREE";
        let avail = 0;
        if (walletRes.ok) {
          const wJson = await walletRes.json();
          if (wJson.success && wJson.data) {
            tier = String(wJson.data.tier || "FREE").toUpperCase();
            avail = Number(wJson.data.totalAvailableCredits || 0);
          }
        }

        let reqCredits = fallbackCredits;
        let baseCr = fallbackCredits;
        if (pricingRes.ok) {
          const pJson = await pricingRes.json();
          const mod = (pJson?.data?.modules || []).find(
            (m: any) => m.moduleType === moduleType
          );
          if (mod) {
            baseCr = Number(mod.clientCredits || fallbackCredits);
            if (mod.supportsTierDiscount && tier === "PREMIUM") {
              reqCredits = Number(mod.premiumDiscountedCredits || baseCr);
            } else if (mod.supportsTierDiscount && tier === "STANDARD") {
              reqCredits = Number(mod.standardDiscountedCredits || baseCr);
            } else {
              reqCredits = baseCr;
            }
          }
        }

        if (active) {
          setUserTier(tier);
          setAvailableCredits(avail);
          setBaseCredits(baseCr);
          setCreditsRequired(reqCredits);
          onCreditsLoaded?.({
            creditsRequired: reqCredits,
            availableCredits: avail,
            userTier: tier,
          });
        }
      } catch {
        // Keep fallback credits
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [moduleType, fallbackCredits]);

  const hasEnough = availableCredits === null || availableCredits >= creditsRequired;
  const savedCredits = Math.max(0, baseCredits - creditsRequired);

  return (
    <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-color)] p-5 mt-4 shadow-xs space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[13.5px] text-[var(--text-muted)] flex items-center gap-1.5">
          <Coins className="w-4 h-4 text-[var(--primary)]" />
          Service Credit Cost
        </span>
        <div className="text-right">
          <span className="text-[16px] font-bold text-[var(--primary)]">
            {creditsRequired} Credits
          </span>
          {savedCredits > 0 && (
            <span className="ml-2 text-[11px] text-[var(--text-muted)] line-through">
              {baseCredits} cr
            </span>
          )}
        </div>
      </div>

      {savedCredits > 0 && (
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-500">
          <Sparkles className="w-3.5 h-3.5" />
          <span>
            {userTier} Plan Discount applied — you save {savedCredits} Credits
          </span>
        </div>
      )}

      <div className="border-b border-[var(--border-color)]/60" />

      <div className="flex items-center justify-between text-[13px]">
        <span className="text-[var(--text-muted)]">Your Available Balance</span>
        <span
          className={`font-bold ${
            hasEnough ? "text-[var(--text-heading)]" : "text-amber-500"
          }`}
        >
          {availableCredits === null ? "Checking..." : `${availableCredits} Credits`}
        </span>
      </div>

      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
        Credits are reserved on request and finalized when an operative is assigned. Pre-assignment cancellations receive a 100% credit refund.
      </p>

      {!hasEnough && availableCredits !== null && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[11.5px] text-amber-600 dark:text-amber-400 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              You need {creditsRequired - availableCredits} more credits.
            </span>
          </div>
          <Link
            href="/billing/plans"
            className="px-3 py-1.5 rounded-full bg-[var(--primary)] text-white text-[11px] font-bold shrink-0"
          >
            Top Up Pack
          </Link>
        </div>
      )}
    </div>
  );
}
