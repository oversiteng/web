"use client";

import React, { useEffect, useState } from "react";
import { Sliders, Save, ShieldCheck, Coins, Clock, Loader2 } from "lucide-react";

interface ModulePricing {
  moduleType: string;
  label: string;
  clientCredits: number;
  baseCostNgn: number;
  agentPayoutNgn: number;
  defaultTurnaroundHours: number;
}

interface SubTier {
  tier: string;
  label: string;
  monthlyCredits: number;
  rolloverAllowed: boolean;
  includesPersonalManager: boolean;
  monthlyPriceNgn: number;
}

interface PricingConfig {
  creditUnitPriceNgn: number;
  modules: ModulePricing[];
  cancellationPolicy: {
    fullRefundWindowHours: number;
    inProgressRefundPct: number;
    agentMobilizationCompPct: number;
  };
  subscriptionTiers: SubTier[];
  updatedAt: string;
}

export default function AdminPricingDashboardPage() {
  const [config, setConfig] = useState<PricingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/v1/admin/pricing", { credentials: "include" });
        const json = await res.json();
        if (json.success && json.data) setConfig(json.data);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    try {
      const res = await fetch("/api/v1/admin/pricing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(config),
      });
      const json = await res.json();
      if (json.success) {
        setConfig(json.data);
        showToast("Pricing, credits & cancellation policy saved.");
      } else {
        showToast(json.error?.message || "Failed to save pricing");
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading || !config) {
    return (
      <div className="flex items-center justify-center py-20 text-xs text-[var(--text-muted)] gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading pricing configuration...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-md bg-[var(--bg-card)] border border-[var(--primary)]/40 text-xs font-semibold text-[var(--text-heading)] shadow-xl">
          {toast}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-heading)] flex items-center gap-2">
            <Sliders className="w-5 h-5 text-[var(--primary)]" />
            Pricing, Credits &amp; Cancellation Policy
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Configure service credits, Agent Task Pay, default turnaround times, subscription tiers, and refund windows.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 h-9 rounded-md bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>Save All Changes</span>
        </button>
      </div>

      {/* 1. Module Service Costs & Agent Pay */}
      <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-color)] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-heading)]">
            Service Module Pricing &amp; Turnaround Defaults
          </h2>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[var(--text-muted)]">1 Credit =</span>
            <input
              type="number"
              value={config.creditUnitPriceNgn}
              onChange={(e) =>
                setConfig({ ...config, creditUnitPriceNgn: Number(e.target.value) || 0 })
              }
              className="w-24 h-8 px-2 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-semibold text-[var(--text-heading)]"
            />
            <span className="text-[var(--text-muted)]">NGN</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-secondary)] text-[var(--text-muted)] uppercase text-[10px] tracking-wider">
              <tr>
                <th className="px-4 py-3">Module</th>
                <th className="px-4 py-3">Client Credits</th>
                <th className="px-4 py-3">Base Cost (₦)</th>
                <th className="px-4 py-3">Agent Pay (₦)</th>
                <th className="px-4 py-3">Default Turnaround (Hrs)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]">
              {config.modules.map((m, idx) => (
                <tr key={m.moduleType}>
                  <td className="px-4 py-3 font-semibold text-[var(--text-heading)]">{m.label}</td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      value={m.clientCredits}
                      onChange={(e) => {
                        const next = [...config.modules];
                        next[idx] = { ...m, clientCredits: Number(e.target.value) || 0 };
                        setConfig({ ...config, modules: next });
                      }}
                      className="w-24 h-8 px-2 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-semibold"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      value={m.baseCostNgn}
                      onChange={(e) => {
                        const next = [...config.modules];
                        next[idx] = { ...m, baseCostNgn: Number(e.target.value) || 0 };
                        setConfig({ ...config, modules: next });
                      }}
                      className="w-28 h-8 px-2 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-semibold"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      value={m.agentPayoutNgn}
                      onChange={(e) => {
                        const next = [...config.modules];
                        next[idx] = { ...m, agentPayoutNgn: Number(e.target.value) || 0 };
                        setConfig({ ...config, modules: next });
                      }}
                      className="w-28 h-8 px-2 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-semibold text-[var(--primary)]"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      value={m.defaultTurnaroundHours}
                      onChange={(e) => {
                        const next = [...config.modules];
                        next[idx] = { ...m, defaultTurnaroundHours: Number(e.target.value) || 24 };
                        setConfig({ ...config, modules: next });
                      }}
                      className="w-20 h-8 px-2 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-semibold"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Subscription Tiers (Monthly Non-Rollover Credits & Personal Manager) */}
      <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Coins className="w-4 h-4 text-[var(--primary)]" />
          <h2 className="text-sm font-semibold text-[var(--text-heading)]">
            Subscription Plans (Monthly Credits — Non-Rollover vs. Top-Up Credits)
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {config.subscriptionTiers.map((t, idx) => (
            <div
              key={t.tier}
              className="rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] p-4 space-y-3 text-xs"
            >
              <div className="flex items-center justify-between">
                <strong className="text-sm text-[var(--text-heading)]">{t.label}</strong>
                <span className="px-2 py-0.5 rounded bg-[var(--primary)]/15 text-[var(--primary)] text-[10px] font-bold">
                  No Rollover
                </span>
              </div>
              <div className="space-y-2">
                <label className="block text-[11px] text-[var(--text-muted)]">
                  Monthly Price (₦)
                  <input
                    type="number"
                    value={t.monthlyPriceNgn}
                    onChange={(e) => {
                      const next = [...config.subscriptionTiers];
                      next[idx] = { ...t, monthlyPriceNgn: Number(e.target.value) || 0 };
                      setConfig({ ...config, subscriptionTiers: next });
                    }}
                    className="mt-1 w-full h-8 px-2 rounded bg-[var(--bg-card)] border border-[var(--border-color)] text-xs font-semibold text-[var(--text-heading)]"
                  />
                </label>
                <label className="block text-[11px] text-[var(--text-muted)]">
                  Monthly Credits Included
                  <input
                    type="number"
                    value={t.monthlyCredits}
                    onChange={(e) => {
                      const next = [...config.subscriptionTiers];
                      next[idx] = { ...t, monthlyCredits: Number(e.target.value) || 0 };
                      setConfig({ ...config, subscriptionTiers: next });
                    }}
                    className="mt-1 w-full h-8 px-2 rounded bg-[var(--bg-card)] border border-[var(--border-color)] text-xs font-semibold text-[var(--text-heading)]"
                  />
                </label>
                <label className="flex items-center gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={t.includesPersonalManager}
                    onChange={(e) => {
                      const next = [...config.subscriptionTiers];
                      next[idx] = { ...t, includesPersonalManager: e.target.checked };
                      setConfig({ ...config, subscriptionTiers: next });
                    }}
                  />
                  <span className="font-medium text-[var(--text-heading)]">
                    Includes Dedicated Personal Manager
                  </span>
                </label>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Task Cancellation & Refund Policy */}
      <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-[var(--primary)]" />
          <h2 className="text-sm font-semibold text-[var(--text-heading)]">
            Task Cancellation &amp; Refund Policy
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <label className="block">
            <span className="text-[var(--text-muted)] block mb-1">Full Refund Window (Hours)</span>
            <input
              type="number"
              value={config.cancellationPolicy.fullRefundWindowHours}
              onChange={(e) =>
                setConfig({
                  ...config,
                  cancellationPolicy: {
                    ...config.cancellationPolicy,
                    fullRefundWindowHours: Number(e.target.value) || 0,
                  },
                })
              }
              className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] font-semibold"
            />
          </label>
          <label className="block">
            <span className="text-[var(--text-muted)] block mb-1">In-Progress Client Partial Refund (%)</span>
            <input
              type="number"
              value={config.cancellationPolicy.inProgressRefundPct}
              onChange={(e) =>
                setConfig({
                  ...config,
                  cancellationPolicy: {
                    ...config.cancellationPolicy,
                    inProgressRefundPct: Number(e.target.value) || 0,
                  },
                })
              }
              className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] font-semibold"
            />
          </label>
          <label className="block">
            <span className="text-[var(--text-muted)] block mb-1">Agent Mobilization Compensation (%)</span>
            <input
              type="number"
              value={config.cancellationPolicy.agentMobilizationCompPct}
              onChange={(e) =>
                setConfig({
                  ...config,
                  cancellationPolicy: {
                    ...config.cancellationPolicy,
                    agentMobilizationCompPct: Number(e.target.value) || 0,
                  },
                })
              }
              className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] font-semibold"
            />
          </label>
        </div>
        <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          Top-up credits purchased separately never expire; monthly subscription credits reset at each billing cycle.
        </p>
      </div>
    </div>
  );
}
