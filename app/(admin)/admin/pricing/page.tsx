"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Sliders,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Building2,
  Coins,
  Layers,
  ShieldCheck,
  PieChart,
  Package,
} from "lucide-react";
import {
  DEFAULT_PARAMETRIC_PRICING_CONFIG,
  ParametricPricingConfig,
  computeDerivedPricing,
} from "@/lib/services/pricingCalculator";

export default function AdminPricingConsolePage() {
  const [config, setConfig] = useState<ParametricPricingConfig>(
    DEFAULT_PARAMETRIC_PRICING_CONFIG
  );
  const [houseAgent, setHouseAgent] = useState<{
    userId: string;
    name: string;
    email: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const getHeaders = (json = false): Record<string, string> => {
    const token =
      typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
    const h: Record<string, string> = {};
    if (json) h["Content-Type"] = "application/json";
    if (token) h["Authorization"] = `Bearer ${token}`;
    return h;
  };

  const loadConfig = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/admin/pricing", {
        credentials: "include",
        headers: getHeaders(),
      });
      const json = await res.json();
      if (json.success && json.data) {
        if (json.data.config) setConfig(json.data.config);
        if (json.data.houseAgent) setHouseAgent(json.data.houseAgent);
      }
    } catch (err) {
      console.error("Failed to load pricing config:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  // Live instant recalculation of EVERY dependent table whenever any input changes!
  const derived = useMemo(() => computeDerivedPricing(config), [config]);

  const splitSum =
    Number(config.treasurySplit.infraReservePct || 0) +
    Number(config.treasurySplit.oversightStaffPct || 0) +
    Number(config.treasurySplit.netProfitPct || 0);
  const splitValid = Math.abs(splitSum - 100) < 0.01;

  const handleSave = async () => {
    if (!splitValid) {
      showToast(`Treasury split must sum to 100% (currently ${splitSum}%).`);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/v1/admin/pricing", {
        method: "PATCH",
        credentials: "include",
        headers: getHeaders(true),
        body: JSON.stringify(config),
      });
      const json = await res.json();
      if (json.success && json.data?.config) {
        setConfig(json.data.config);
        showToast(json.message || "Parametric pricing saved & recalculated live!");
      } else {
        showToast(json?.error?.message || "Failed to save pricing config");
      }
    } catch {
      showToast("Network error while saving pricing config");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {toast && (
        <div className="fixed top-4 right-4 z-50 flex items-center gap-2 bg-[var(--bg-card)] border border-[var(--primary)]/40 text-[var(--text-heading)] px-4 py-2.5 rounded-lg shadow-xl text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[var(--border-color)]">
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-widest text-[var(--primary)] flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5" />
            Parametric Credit &amp; Revenue Engine
          </p>
          <h1 className="text-xl font-bold text-[var(--text-heading)] tracking-tight mt-0.5">
            Live Pricing, Credits, Agent Pay &amp; Treasury Controls
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Edit any variable below — every subscription credit allotment, pack price, module payout, and margin recalculates in real time.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadConfig}
            className="p-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
            title="Reload saved config"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !splitValid}
            className="px-4 py-2 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Publishing..." : "Save & Publish Live"}</span>
          </button>
        </div>
      </div>

      {/* Live Master Summary Strip + House Agent Indicator */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Base Credit Value
          </p>
          <p className="text-xl font-bold text-[var(--primary)] mt-1 tabular-nums">
            ₦{config.creditValueNgn.toLocaleString()} / cr
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Fulfillment Reserve / Credit
          </p>
          <p className="text-xl font-bold text-[var(--text-heading)] mt-1 tabular-nums">
            ₦{derived.fulfillmentReservePerCreditNgn.toLocaleString()}
            <span className="text-xs font-normal text-[var(--text-muted)] ml-1">
              ({config.defaultAgentPayoutPct}%)
            </span>
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Agent Pay Ceiling Guardrail
          </p>
          <p className="text-xl font-bold text-amber-500 mt-1 tabular-nums">
            {config.maxAgentPayoutCeilingPct}% max
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--primary)]/30">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--primary)] flex items-center gap-1">
            <Building2 className="w-3 h-3" />
            House Account (Internal Staff)
          </p>
          <p className="text-xs font-bold text-[var(--text-heading)] mt-1 truncate">
            {houseAgent?.name || "Oversite Operations"}
          </p>
          <p className="text-[10.5px] text-[var(--text-muted)] truncate">
            {houseAgent?.email || "ops-agent@oversite.ng"}
          </p>
        </div>
      </div>

      {/* Section 1: Global Master Variables */}
      <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
            <Coins className="w-3.5 h-3.5 text-[var(--primary)]" />
            1. Global Master Variables (Recalculates Everything Below)
          </h2>
        </div>
        <div className="p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
              1 Credit Value (₦)
            </label>
            <input
              type="number"
              min={50}
              value={config.creditValueNgn}
              onChange={(e) =>
                setConfig({ ...config, creditValueNgn: Math.max(50, Number(e.target.value) || 0) })
              }
              className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-bold text-[var(--primary)]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
              Single-Task Rate (₦/cr)
            </label>
            <input
              type="number"
              min={50}
              value={config.singleTaskCreditRateNgn}
              onChange={(e) =>
                setConfig({ ...config, singleTaskCreditRateNgn: Number(e.target.value) || 0 })
              }
              className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-bold text-[var(--text-heading)]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
              Default Agent Pay (%)
            </label>
            <input
              type="number"
              min={10}
              max={80}
              value={config.defaultAgentPayoutPct}
              onChange={(e) =>
                setConfig({ ...config, defaultAgentPayoutPct: Number(e.target.value) || 0 })
              }
              className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-bold text-[var(--text-heading)]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
              Max Agent Ceiling (%)
            </label>
            <input
              type="number"
              min={20}
              max={85}
              value={config.maxAgentPayoutCeilingPct}
              onChange={(e) =>
                setConfig({ ...config, maxAgentPayoutCeilingPct: Number(e.target.value) || 0 })
              }
              className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-bold text-amber-500"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
              Outer Zone Multiplier
            </label>
            <input
              type="number"
              step="0.1"
              min={1}
              value={config.outerZoneMultiplier}
              onChange={(e) =>
                setConfig({ ...config, outerZoneMultiplier: Number(e.target.value) || 1 })
              }
              className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-bold text-[var(--text-heading)]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
              Complexity Multiplier
            </label>
            <input
              type="number"
              step="0.1"
              min={1}
              value={config.complexityMultiplier}
              onChange={(e) =>
                setConfig({ ...config, complexityMultiplier: Number(e.target.value) || 1 })
              }
              className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-bold text-[var(--text-heading)]"
            />
          </div>
        </div>
      </div>

      {/* Section 2: Yearly Subscription Tiers (Live Auto-Calculated Credits & Profit) */}
      <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--primary)]" />
            2. Yearly Subscription Tiers (No Monthly Billing)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/30 text-[10px] uppercase text-[var(--text-muted)]">
                <th className="text-left p-3">Tier</th>
                <th className="text-right p-3">Yearly Price (₦)</th>
                <th className="text-right p-3">Platform Fee (₦)</th>
                <th className="text-right p-3">Auto Credits / Yr</th>
                <th className="text-right p-3">Pack Disc %</th>
                <th className="text-right p-3">Vuln Disc %</th>
                <th className="text-right p-3">Max Props</th>
                <th className="text-right p-3">Max Agent Cost</th>
                <th className="text-right p-3">Guaranteed Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]">
              {derived.tiers.map((tier, idx) => (
                <tr key={tier.tier} className="hover:bg-[var(--bg-secondary)]/20">
                  <td className="p-3 font-bold text-[var(--text-heading)]">{tier.label}</td>
                  <td className="p-2 text-right">
                    <input
                      type="number"
                      disabled={tier.tier === "FREE"}
                      value={tier.yearlyPriceNgn}
                      onChange={(e) => {
                        const next = [...config.tiers];
                        next[idx] = { ...next[idx], yearlyPriceNgn: Number(e.target.value) || 0 };
                        setConfig({ ...config, tiers: next });
                      }}
                      className="w-24 h-8 px-2 text-right rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] font-bold disabled:opacity-50"
                    />
                  </td>
                  <td className="p-2 text-right">
                    <input
                      type="number"
                      disabled={tier.tier === "FREE"}
                      value={tier.platformFeeNgn}
                      onChange={(e) => {
                        const next = [...config.tiers];
                        next[idx] = { ...next[idx], platformFeeNgn: Number(e.target.value) || 0 };
                        setConfig({ ...config, tiers: next });
                      }}
                      className="w-24 h-8 px-2 text-right rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] font-bold text-[var(--primary)] disabled:opacity-50"
                    />
                  </td>
                  <td className="p-3 text-right font-bold tabular-nums text-[var(--text-heading)]">
                    {tier.includedCredits} cr
                    <span className="block text-[10px] font-normal text-[var(--text-muted)]">
                      ₦{tier.includedCreditsValueNgn.toLocaleString()}
                    </span>
                  </td>
                  <td className="p-2 text-right">
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={tier.topUpDiscountPct}
                      onChange={(e) => {
                        const next = [...config.tiers];
                        next[idx] = { ...next[idx], topUpDiscountPct: Number(e.target.value) || 0 };
                        setConfig({ ...config, tiers: next });
                      }}
                      className="w-16 h-8 px-2 text-right rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] font-bold"
                    />
                  </td>
                  <td className="p-2 text-right">
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={tier.vulnTestDiscountPct}
                      onChange={(e) => {
                        const next = [...config.tiers];
                        next[idx] = {
                          ...next[idx],
                          vulnTestDiscountPct: Number(e.target.value) || 0,
                        };
                        setConfig({ ...config, tiers: next });
                      }}
                      className="w-16 h-8 px-2 text-right rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] font-bold"
                    />
                  </td>
                  <td className="p-2 text-right">
                    <input
                      type="number"
                      min={0}
                      value={tier.maxListedProperties}
                      onChange={(e) => {
                        const next = [...config.tiers];
                        next[idx] = {
                          ...next[idx],
                          maxListedProperties: Number(e.target.value) || 0,
                        };
                        setConfig({ ...config, tiers: next });
                      }}
                      className="w-14 h-8 px-2 text-right rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] font-bold"
                    />
                  </td>
                  <td className="p-3 text-right tabular-nums text-[var(--text-muted)]">
                    ₦{tier.maxAgentLiabilityNgn.toLocaleString()}
                  </td>
                  <td className="p-3 text-right font-bold tabular-nums text-emerald-500">
                    ₦{tier.totalOversiteProfitNgn.toLocaleString()}
                    <span className="block text-[10px] font-semibold">
                      {tier.grossMarginPct}% margin
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 3: Service Module Credit Weights & Auto Agent Pay */}
      <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[var(--primary)]" />
            3. Service Module Credit Weights &amp; Fair Agent Payouts
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/30 text-[10px] uppercase text-[var(--text-muted)]">
                <th className="text-left p-3">Module</th>
                <th className="text-right p-3">Client Credits</th>
                <th className="text-right p-3">Implied Value (₦)</th>
                <th className="text-right p-3">Agent Pay Override (₦)</th>
                <th className="text-right p-3">Effective Agent Pay</th>
                <th className="text-right p-3">Oversite Margin</th>
                <th className="text-right p-3">Default SLA (h)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]">
              {derived.modules.map((mod, idx) => (
                <tr key={mod.moduleType} className="hover:bg-[var(--bg-secondary)]/20">
                  <td className="p-3 font-semibold text-[var(--text-heading)]">
                    {mod.label}
                    {mod.supportsTierDiscount && (
                      <span className="block text-[10px] font-normal text-[var(--primary)]">
                        Std: {mod.standardDiscountedCredits} cr · Prem: {mod.premiumDiscountedCredits} cr
                      </span>
                    )}
                  </td>
                  <td className="p-2 text-right">
                    <input
                      type="number"
                      min={1}
                      value={mod.clientCredits}
                      onChange={(e) => {
                        const next = [...config.modules];
                        next[idx] = { ...next[idx], clientCredits: Number(e.target.value) || 1 };
                        setConfig({ ...config, modules: next });
                      }}
                      className="w-20 h-8 px-2 text-right rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] font-bold text-[var(--primary)]"
                    />
                  </td>
                  <td className="p-3 text-right tabular-nums font-medium">
                    ₦{mod.impliedNgnValue.toLocaleString()}
                  </td>
                  <td className="p-2 text-right">
                    <input
                      type="number"
                      placeholder="Auto"
                      value={mod.agentPayOverrideNgn ?? ""}
                      onChange={(e) => {
                        const next = [...config.modules];
                        const val = e.target.value.trim();
                        next[idx] = {
                          ...next[idx],
                          agentPayOverrideNgn: val ? Number(val) : null,
                        };
                        setConfig({ ...config, modules: next });
                      }}
                      className="w-24 h-8 px-2 text-right rounded bg-[var(--bg-secondary)] border border-[var(--border-color)]"
                    />
                  </td>
                  <td className="p-3 text-right font-bold tabular-nums text-[var(--text-heading)]">
                    ₦{mod.defaultAgentPayoutNgn.toLocaleString()}
                  </td>
                  <td className="p-3 text-right font-bold tabular-nums text-emerald-500">
                    ₦{mod.oversiteGrossMarginNgn.toLocaleString()} ({mod.grossMarginPct}%)
                  </td>
                  <td className="p-2 text-right">
                    <input
                      type="number"
                      min={6}
                      value={mod.defaultTurnaroundHours}
                      onChange={(e) => {
                        const next = [...config.modules];
                        next[idx] = {
                          ...next[idx],
                          defaultTurnaroundHours: Number(e.target.value) || 24,
                        };
                        setConfig({ ...config, modules: next });
                      }}
                      className="w-16 h-8 px-2 text-right rounded bg-[var(--bg-secondary)] border border-[var(--border-color)]"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 4: Prepaid Credit Packs (Live Tier Discount Matrix) */}
      <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-[var(--primary)]" />
            4. Prepaid Credit Packs (Auto-Calculated Across All Tiers)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/30 text-[10px] uppercase text-[var(--text-muted)]">
                <th className="text-left p-3">Pack</th>
                <th className="text-right p-3">Credits</th>
                <th className="text-right p-3">Free (0% off)</th>
                <th className="text-right p-3">Basic</th>
                <th className="text-right p-3">Standard</th>
                <th className="text-right p-3">Premium</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]">
              {derived.packs.map((pack, idx) => (
                <tr key={pack.id} className="hover:bg-[var(--bg-secondary)]/20">
                  <td className="p-3 font-bold text-[var(--text-heading)]">{pack.label}</td>
                  <td className="p-2 text-right">
                    <input
                      type="number"
                      min={10}
                      value={pack.credits}
                      onChange={(e) => {
                        const next = [...config.packs];
                        next[idx] = { ...next[idx], credits: Number(e.target.value) || 10 };
                        setConfig({ ...config, packs: next });
                      }}
                      className="w-20 h-8 px-2 text-right rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] font-bold"
                    />
                  </td>
                  <td className="p-3 text-right tabular-nums">
                    ₦{(pack.pricesByTier.FREE || pack.basePriceNgn).toLocaleString()}
                  </td>
                  <td className="p-3 text-right tabular-nums text-[var(--primary)] font-semibold">
                    ₦{(pack.pricesByTier.BASIC || pack.basePriceNgn).toLocaleString()}
                  </td>
                  <td className="p-3 text-right tabular-nums text-[var(--primary)] font-semibold">
                    ₦{(pack.pricesByTier.STANDARD || pack.basePriceNgn).toLocaleString()}
                  </td>
                  <td className="p-3 text-right tabular-nums text-emerald-500 font-bold">
                    ₦{(pack.pricesByTier.PREMIUM || pack.basePriceNgn).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 5: 4-Bucket Treasury Margin Split & Cancellation Policy */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
              <PieChart className="w-3.5 h-3.5 text-[var(--primary)]" />
              5. Gross Margin 3-Way Treasury Split (After Agent Pay)
            </h2>
            <span
              className={`text-[10.5px] font-bold px-2 py-0.5 rounded ${
                splitValid
                  ? "bg-emerald-500/15 text-emerald-500"
                  : "bg-red-500/15 text-red-500"
              }`}
            >
              Total: {splitSum}%
            </span>
          </div>
          <div className="p-4 grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
                Infrastructure (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={config.treasurySplit.infraReservePct}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    treasurySplit: {
                      ...config.treasurySplit,
                      infraReservePct: Number(e.target.value) || 0,
                    },
                  })
                }
                className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
                Internal Staff / QA (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={config.treasurySplit.oversightStaffPct}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    treasurySplit: {
                      ...config.treasurySplit,
                      oversightStaffPct: Number(e.target.value) || 0,
                    },
                  })
                }
                className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
                Net Platform Profit (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={config.treasurySplit.netProfitPct}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    treasurySplit: {
                      ...config.treasurySplit,
                      netProfitPct: Number(e.target.value) || 0,
                    },
                  })
                }
                className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-bold text-emerald-500"
              />
            </div>
          </div>
          {!splitValid && (
            <div className="px-4 pb-3 flex items-center gap-1.5 text-xs text-red-500 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Infrastructure + Internal Staff + Net Profit must equal exactly 100%.</span>
            </div>
          )}
        </div>

        <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)]">
              6. Cancellation Credit Refund Policy
            </h2>
          </div>
          <div className="p-4 grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
                Pre-Assign Refund (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={config.cancellationPolicy.preAssignRefundPct}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    cancellationPolicy: {
                      ...config.cancellationPolicy,
                      preAssignRefundPct: Number(e.target.value) || 0,
                    },
                  })
                }
                className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
                Dispatched Refund (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={config.cancellationPolicy.dispatchedRefundPct}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    cancellationPolicy: {
                      ...config.cancellationPolicy,
                      dispatchedRefundPct: Number(e.target.value) || 0,
                    },
                  })
                }
                className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
                Completed Refund (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={config.cancellationPolicy.completedRefundPct}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    cancellationPolicy: {
                      ...config.cancellationPolicy,
                      completedRefundPct: Number(e.target.value) || 0,
                    },
                  })
                }
                className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-bold"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
