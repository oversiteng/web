"use client";

import React, { useEffect, useState } from "react";
import {
  Sliders,
  Building2,
  Send,
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from "lucide-react";

interface AdminTaskReclassifyPanelProps {
  taskId: string;
  currentModuleType: string;
  currentTitle?: string | null;
  currentDescription?: string | null;
  currentLocationAddress?: string | null;
  currentPriceNgn?: number | null;
  currentFormData?: Record<string, any> | null;
  onUpdated?: () => void;
}

interface PricingModule {
  moduleType: string;
  label: string;
  clientCredits: number;
  defaultAgentPayoutNgn: number;
}

export function AdminTaskReclassifyPanel({
  taskId,
  currentModuleType,
  currentTitle,
  currentDescription,
  currentLocationAddress,
  currentPriceNgn,
  currentFormData,
  onUpdated,
}: AdminTaskReclassifyPanelProps) {
  const [modules, setModules] = useState<PricingModule[]>([]);
  const [creditValueNgn, setCreditValueNgn] = useState(500);
  const [maxCeilingPct, setMaxCeilingPct] = useState(55);
  const [houseAgentName, setHouseAgentName] = useState("Oversite Operations");

  const [revisedTitle, setRevisedTitle] = useState(currentTitle || "");
  const [revisedLocationAddress, setRevisedLocationAddress] = useState(currentLocationAddress || "");
  const [revisedDescription, setRevisedDescription] = useState(currentDescription || "");
  const [selectedModule, setSelectedModule] = useState(currentModuleType);
  const explicitCredits =
    typeof currentFormData?.creditsRequired === "number" && currentFormData.creditsRequired > 0
      ? currentFormData.creditsRequired
      : typeof currentFormData?.creditsSpent === "number" && currentFormData.creditsSpent > 0
        ? currentFormData.creditsSpent
        : null;
  const initialCreditVal = Number(currentFormData?.creditValueNgn || 500);

  const [revisedCredits, setRevisedCredits] = useState<number>(
    explicitCredits ?? Math.max(1, Math.round(Number(currentPriceNgn || 10000) / Math.max(1, initialCreditVal)))
  );
  const [clientExplanation, setClientExplanation] = useState("");
  const [effortWeight, setEffortWeight] = useState<"LIGHT" | "STANDARD" | "HEAVY">(
    (currentFormData?.effortWeight as any) || "STANDARD"
  );
  const [customAgentPayNgn, setCustomAgentPayNgn] = useState<string>(
    currentFormData?.agentPayoutNgn ? String(currentFormData.agentPayoutNgn) : ""
  );
  const [assignToHouseAgent, setAssignToHouseAgent] = useState<boolean>(
    Boolean(currentFormData?.isHouseAccountTask)
  );
  const [internalAssigneeName, setInternalAssigneeName] = useState<string>(
    currentFormData?.internalAssigneeName || ""
  );
  const [requireClientApproval, setRequireClientApproval] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    async function loadPricing() {
      try {
        const token =
          typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const res = await fetch("/api/v1/admin/pricing", {
          credentials: "include",
          headers,
        });
        const json = await res.json();
        if (json.success && json.data) {
          const loadedModules: PricingModule[] = json.data.modules || [];
          setModules(loadedModules);
          if (json.data.config?.creditValueNgn) {
            setCreditValueNgn(json.data.config.creditValueNgn);
          }
          if (json.data.config?.maxAgentPayoutCeilingPct) {
            setMaxCeilingPct(json.data.config.maxAgentPayoutCeilingPct);
          }
          if (json.data.houseAgent?.name) {
            setHouseAgentName(json.data.houseAgent.name);
          }
          if (explicitCredits === null) {
            const matched = loadedModules.find((m) => m.moduleType === currentModuleType);
            if (matched && matched.clientCredits > 0) {
              setRevisedCredits(matched.clientCredits);
            }
          }
        }
      } catch {
        // Non-blocking fallback
      }
    }
    loadPricing();
  }, []);

  const activeMod = modules.find((m) => m.moduleType === selectedModule);
  const effortMult = effortWeight === "LIGHT" ? 0.8 : effortWeight === "HEAVY" ? 1.25 : 1.0;
  const impliedNgn = Math.max(1, revisedCredits) * creditValueNgn;
  const autoAgentPay = activeMod
    ? Math.round(activeMod.defaultAgentPayoutNgn * effortMult)
    : Math.round(impliedNgn * 0.4 * effortMult);
  const effectiveAgentPay =
    customAgentPayNgn.trim() && Number(customAgentPayNgn) > 0
      ? Math.round(Number(customAgentPayNgn))
      : autoAgentPay;
  const agentPayPct = impliedNgn > 0 ? Number(((effectiveAgentPay / impliedNgn) * 100).toFixed(1)) : 0;
  const exceedsCeiling = !assignToHouseAgent && agentPayPct > maxCeilingPct;

  const handleModuleChange = (nextModType: string) => {
    setSelectedModule(nextModType);
    const match = modules.find((m) => m.moduleType === nextModType);
    if (match) {
      setRevisedCredits(match.clientCredits);
      setCustomAgentPayNgn("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`/api/v1/admin/tasks/${taskId}/reclassify-quote`, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          newModuleType: selectedModule,
          revisedTitle: revisedTitle.trim() || undefined,
          revisedLocationAddress: revisedLocationAddress.trim(),
          revisedDescription: revisedDescription.trim(),
          revisedCredits: Number(revisedCredits),
          clientExplanation: clientExplanation.trim() || undefined,
          effortWeight,
          agentPayoutNgnOverride:
            customAgentPayNgn.trim() && Number(customAgentPayNgn) > 0
              ? Number(customAgentPayNgn)
              : undefined,
          assignToHouseAgent,
          internalAssigneeName: internalAssigneeName.trim() || undefined,
          requireClientApproval,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setFeedback({ type: "ok", text: json.message || "Updated successfully." });
        setClientExplanation("");
        onUpdated?.();
      } else {
        setFeedback({
          type: "err",
          text: json?.error?.message || "Failed to update scope/quote.",
        });
      }
    } catch {
      setFeedback({ type: "err", text: "Network error while saving." });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden shadow-xs"
    >
      <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40 flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
          <Sliders className="w-3.5 h-3.5 text-[var(--primary)]" />
          Scope Re-Classification, Credit Quote &amp; Agent Weighting
        </h3>
        <span className="text-[10.5px] font-mono text-[var(--text-muted)]">
          1 cr = ₦{creditValueNgn.toLocaleString()}
        </span>
      </div>

      <div className="p-4 space-y-4 text-xs">
        {/* Row 0: Edit Task Title, Site Location & Brief */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
              Task / Project Title
            </label>
            <input
              type="text"
              value={revisedTitle}
              onChange={(e) => setRevisedTitle(e.target.value)}
              placeholder="Refine task or project title"
              className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
              Site Location / Address
            </label>
            <input
              type="text"
              value={revisedLocationAddress}
              onChange={(e) => setRevisedLocationAddress(e.target.value)}
              placeholder="Locate or clarify site address"
              className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
            Task / Project Brief &amp; Scope Description
          </label>
          <textarea
            rows={3}
            value={revisedDescription}
            onChange={(e) => setRevisedDescription(e.target.value)}
            placeholder="Edit or clarify the task scope before sending back to client for approval..."
            className="w-full p-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
          />
        </div>

        {/* Row 1: Module & Revised Credits */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
              Task Module (Re-Classify if Miscategorized)
            </label>
            <select
              value={selectedModule}
              onChange={(e) => handleModuleChange(e.target.value)}
              className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-semibold text-[var(--text-heading)]"
            >
              {(modules.length > 0
                ? modules
                : [{ moduleType: currentModuleType, label: currentModuleType, clientCredits: revisedCredits, defaultAgentPayoutNgn: autoAgentPay }]
              ).map((m) => (
                <option key={m.moduleType} value={m.moduleType}>
                  {m.label} ({m.clientCredits} Credits)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
              Revised Client Credit Cost (Credits Only)
            </label>
            <input
              type="number"
              min={1}
              value={revisedCredits}
              onChange={(e) => setRevisedCredits(Math.max(1, Number(e.target.value) || 1))}
              className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-bold text-[var(--primary)]"
            />
          </div>
        </div>

        {/* Row 2: Client Explanation */}
        <div>
          <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
            Client Explanation (Sent in Credits Only — Never Cash)
          </label>
          <textarea
            rows={2}
            value={clientExplanation}
            onChange={(e) => setClientExplanation(e.target.value)}
            placeholder="e.g. Based on your brief, this requires a full Land Registry Search under Due Diligence (100 Credits) rather than a Quick Errand."
            className="w-full p-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
          />
        </div>

        {/* Row 3: House Account vs External Agent Effort Weighting */}
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)]/50 border border-[var(--border-color)] space-y-3">
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[var(--primary)]" />
              <div>
                <span className="font-bold text-[var(--text-heading)] block">
                  Assign to House Account ({houseAgentName})
                </span>
                <span className="text-[10.5px] text-[var(--text-muted)]">
                  Executed by salaried internal staff — earnings stay inside Oversite (Bucket 3 Payroll Pool)
                </span>
              </div>
            </div>
            <input
              type="checkbox"
              checked={assignToHouseAgent}
              onChange={(e) => setAssignToHouseAgent(e.target.checked)}
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>

          {assignToHouseAgent ? (
            <div>
              <label className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
                Internal Staff Reference (Private — Invisible to Client)
              </label>
              <input
                type="text"
                value={internalAssigneeName}
                onChange={(e) => setInternalAssigneeName(e.target.value)}
                placeholder="e.g. Tunde A. (Lagos Field Team)"
                className="w-full h-8 px-2.5 rounded bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
              />
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-[10.5px] font-semibold uppercase text-[var(--text-muted)]">
                  External Agent Effort Weight
                </span>
                <div className="inline-flex rounded-md border border-[var(--border-color)] bg-[var(--bg-card)] p-0.5">
                  {(["LIGHT", "STANDARD", "HEAVY"] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => {
                        setEffortWeight(w);
                        setCustomAgentPayNgn("");
                      }}
                      className={`px-2.5 py-1 rounded text-[10px] font-bold cursor-pointer ${
                        effortWeight === w && !customAgentPayNgn
                          ? "bg-[var(--primary)] text-white"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      {w === "LIGHT" ? "Light 0.8×" : w === "HEAVY" ? "Heavy 1.25×" : "Standard 1×"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                <div>
                  <label className="block text-[10px] text-[var(--text-muted)] mb-1">
                    Custom NGN Override (Optional)
                  </label>
                  <input
                    type="number"
                    placeholder={`Auto: ₦${autoAgentPay.toLocaleString()}`}
                    value={customAgentPayNgn}
                    onChange={(e) => setCustomAgentPayNgn(e.target.value)}
                    className="w-full h-8 px-2.5 rounded bg-[var(--bg-card)] border border-[var(--border-color)] text-xs font-bold"
                  />
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-[10px] text-[var(--text-muted)]">
                    Implied Value: ₦{impliedNgn.toLocaleString()}
                  </p>
                  <p className="font-bold text-[var(--text-heading)]">
                    Agent Pay: ₦{effectiveAgentPay.toLocaleString()} ({agentPayPct}%)
                  </p>
                  <p
                    className={`text-[10.5px] font-bold ${
                      exceedsCeiling ? "text-amber-500" : "text-emerald-500"
                    }`}
                  >
                    Oversite Margin: ₦{Math.max(0, impliedNgn - effectiveAgentPay).toLocaleString()} (
                    {Math.max(0, Number((100 - agentPayPct).toFixed(1)))}%)
                  </p>
                </div>
              </div>

              {exceedsCeiling && (
                <div className="flex items-center gap-1.5 text-[11px] text-amber-500 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Guardrail Warning: Agent pay ({agentPayPct}%) exceeds {maxCeilingPct}% ceiling.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={requireClientApproval}
              onChange={(e) => setRequireClientApproval(e.target.checked)}
              className="accent-[var(--primary)]"
            />
            <span>Require client approval if module or credits changed</span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>Save Weighting &amp; Send Quote</span>
          </button>
        </div>

        {feedback && (
          <div
            className={`p-2.5 rounded-md text-xs font-semibold flex items-center gap-2 ${
              feedback.type === "ok"
                ? "bg-emerald-500/10 text-emerald-500"
                : "bg-red-500/10 text-red-500"
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}
      </div>
    </form>
  );
}
