"use client";

import { useState, useEffect } from "react";
import {
  Settings,
  Save,
  Percent,
  Users,
  CheckCircle2,
  Sliders,
  Search,
} from "lucide-react";
import { DynamicLoadingState } from "@/components/ui/DynamicLoadingState";

export default function AdminSettingsPage() {
  const [defaultDeductionPct, setDefaultDeductionPct] = useState("30");
  const [emergencySurchargePct, setEmergencySurchargePct] = useState("30");
  const [manualQuoteThresholdNgn, setManualQuoteThresholdNgn] = useState("100000");
  const [extraStopFeeNgn, setExtraStopFeeNgn] = useState("7500");
  const [officialDocsFeeNgn, setOfficialDocsFeeNgn] = useState("15000");
  const [moduleBaseFees, setModuleBaseFees] = useState<Record<string, number>>({});
  const [waitlist, setWaitlist] = useState<any[]>([]);
  const [waitlistSearch, setWaitlistSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  useEffect(() => {
    async function loadSettings() {
      try {
        const token =
          typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const res = await fetch("/api/v1/admin/settings", {
          credentials: "include",
          headers,
        });
        const json = await res.json();
        if (json.success && json.data) {
          const cfg = json.data.config || {};
          setDefaultDeductionPct(String(cfg.defaultDeductionPct ?? 30));
          setEmergencySurchargePct(String(cfg.emergencySurchargePct ?? 30));
          setManualQuoteThresholdNgn(String(cfg.manualQuoteThresholdNgn ?? 100000));
          setExtraStopFeeNgn(String(cfg.extraStopFeeNgn ?? 7500));
          setOfficialDocsFeeNgn(String(cfg.officialDocsFeeNgn ?? 15000));
          setModuleBaseFees(cfg.moduleBaseFees || {});
          setWaitlist(json.data.waitlist || []);
        }
      } catch (err) {
        console.error("Failed to load settings:", err);
      } finally {
        setIsLoading(false);
      }
    }
    loadSettings();
  }, []);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/v1/admin/settings", {
        method: "PUT",
        credentials: "include",
        headers,
        body: JSON.stringify({
          defaultDeductionPct: Number(defaultDeductionPct),
          emergencySurchargePct: Number(emergencySurchargePct),
          manualQuoteThresholdNgn: Number(manualQuoteThresholdNgn),
          extraStopFeeNgn: Number(extraStopFeeNgn),
          officialDocsFeeNgn: Number(officialDocsFeeNgn),
          moduleBaseFees,
        }),
      });
      const json = await res.json();
      if (json.success) {
        showToast(json.message || "Platform configuration saved!");
      } else {
        showToast(json.error?.message || "Failed to save settings");
      }
    } catch (err: any) {
      showToast(err.message || "Error saving settings");
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateWaitlist = async (id: string, status: string) => {
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/v1/admin/settings", {
        method: "PUT",
        credentials: "include",
        headers,
        body: JSON.stringify({ waitlistId: id, waitlistStatus: status }),
      });
      const json = await res.json();
      if (json.success) {
        setWaitlist((prev) =>
          prev.map((w) => (w.id === id ? { ...w, status } : w))
        );
        showToast(`Waitlist lead marked as ${status}`);
      }
    } catch {
      showToast("Failed to update waitlist lead");
    }
  };

  const filteredWaitlist = waitlist.filter((w) => {
    if (!waitlistSearch.trim()) return true;
    const q = waitlistSearch.toLowerCase();
    return (
      (w.name && w.name.toLowerCase().includes(q)) ||
      (w.email && w.email.toLowerCase().includes(q)) ||
      (w.interest && w.interest.toLowerCase().includes(q))
    );
  });

  if (isLoading) {
    return <DynamicLoadingState variant="documents" count={3} />;
  }

  return (
    <div className="space-y-5">
      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 flex items-center gap-2 bg-[var(--bg-card)] border border-[var(--primary)]/40 text-[var(--text-heading)] px-4 py-2.5 rounded-lg shadow-xl text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="pb-4 border-b border-[var(--border-color)]">
        <p className="text-[10.5px] font-semibold uppercase tracking-widest text-[var(--primary)] flex items-center gap-1.5">
          <Settings className="w-3.5 h-3.5" />
          System Configuration
        </p>
        <h1 className="text-xl font-bold text-[var(--text-heading)] tracking-tight mt-0.5">
          Platform Backbone &amp; Waitlist Controls
        </h1>
        <p className="text-xs text-[var(--text-muted)] mt-0.5">
          Configure default Client-to-Operative margin percentages, service base fees, and manage incoming waitlist leads.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form onSubmit={handleSaveConfig} className="lg:col-span-8 space-y-5">
          {/* Card 1: Margin & Surcharge Rules */}
          <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-[var(--primary)]" />
                Dual-Price Margin &amp; Surcharge Rules
              </h2>
            </div>

            <div className="p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Default Auto-Deducted Platform Margin (%)
                  </label>
                  <div className="relative">
                    <Percent className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-muted)]" />
                    <input
                      type="number"
                      value={defaultDeductionPct}
                      onChange={(e) => setDefaultDeductionPct(e.target.value)}
                      className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md pl-8 pr-3 text-xs font-bold text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                    />
                  </div>
                  <p className="text-[10.5px] text-[var(--text-muted)] mt-1">
                    Suggests default Operative Pay (e.g. 30% deduction means ₦1,000 Client Fee suggests ₦700 Operative Pay).
                  </p>
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Express / Emergency Surcharge (%)
                  </label>
                  <div className="relative">
                    <Percent className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-muted)]" />
                    <input
                      type="number"
                      value={emergencySurchargePct}
                      onChange={(e) => setEmergencySurchargePct(e.target.value)}
                      className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md pl-8 pr-3 text-xs font-bold text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                    />
                  </div>
                  <p className="text-[10.5px] text-[var(--text-muted)] mt-1">
                    Applied automatically to priority express task dispatches.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Manual Quote Floor (₦)
                  </label>
                  <input
                    type="number"
                    value={manualQuoteThresholdNgn}
                    onChange={(e) => setManualQuoteThresholdNgn(e.target.value)}
                    className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md px-3 text-xs font-bold text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Extra Waypoint Fee (₦)
                  </label>
                  <input
                    type="number"
                    value={extraStopFeeNgn}
                    onChange={(e) => setExtraStopFeeNgn(e.target.value)}
                    className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md px-3 text-xs font-bold text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Registry Filing Fee (₦)
                  </label>
                  <input
                    type="number"
                    value={officialDocsFeeNgn}
                    onChange={(e) => setOfficialDocsFeeNgn(e.target.value)}
                    className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md px-3 text-xs font-bold text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Service Module Base Fees */}
          <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)]">
                Service Module Base Client Fees (₦)
              </h2>
            </div>

            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {Object.entries(moduleBaseFees).map(([modKey, feeVal]) => (
                <div
                  key={modKey}
                  className="px-3 py-2 rounded-md bg-[var(--bg-secondary)]/60 border border-[var(--border-color)] flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-semibold text-[var(--text-heading)]">
                    {modKey.replace(/_/g, " ")}
                  </span>
                  <input
                    type="number"
                    value={feeVal}
                    onChange={(e) =>
                      setModuleBaseFees((prev) => ({
                        ...prev,
                        [modKey]: Number(e.target.value),
                      }))
                    }
                    className="w-28 h-8 bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2 text-xs font-bold text-right text-[var(--primary)] tabular-nums focus:outline-none focus:border-[var(--primary)]"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2.5 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? "Saving..." : "Save Platform Configuration"}</span>
            </button>
          </div>
        </form>

        {/* Right 4 Columns: Waitlist Leads */}
        <div className="lg:col-span-4 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden h-fit">
          <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[var(--primary)]" />
              Waitlist Leads ({waitlist.length})
            </h2>
          </div>

          <div className="p-3 border-b border-[var(--border-color)]">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-muted)]" />
              <input
                type="text"
                value={waitlistSearch}
                onChange={(e) => setWaitlistSearch(e.target.value)}
                placeholder="Search leads by name or email..."
                className="w-full h-8 pl-8 pr-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
              />
            </div>
          </div>

          {filteredWaitlist.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] p-6 text-center">
              No waitlist entries found.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-color)] max-h-[520px] overflow-y-auto">
              {filteredWaitlist.map((w: any) => (
                <div key={w.id} className="p-3.5 space-y-2 text-xs hover:bg-[var(--bg-secondary)]/30">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-heading)] truncate">
                      {w.name || w.email}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--primary)]/15 text-[var(--primary)] font-bold shrink-0">
                      {w.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">
                    {w.email} {w.interest ? `· ${w.interest}` : ""}
                  </p>
                  <div className="flex items-center gap-1.5 pt-0.5">
                    {["PENDING", "CONTACTED", "CONVERTED"].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleUpdateWaitlist(w.id, st)}
                        className={`px-2 py-1 rounded text-[10px] font-semibold cursor-pointer transition-colors ${
                          w.status === st
                            ? "bg-[var(--primary)] text-white"
                            : "bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
