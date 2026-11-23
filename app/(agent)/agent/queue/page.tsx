"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { formatCurrency, formatTimeAgo, getModuleName, stripTaskModulePrefix } from "@/lib/utils";
import { AgentTopNav } from "@/components/agent/AgentTopNav";
import {
  MapPin,
  Clock,
  CheckCircle2,
  Check,
  Loader2,
  Inbox,
  Send,
  X,
  UserCheck,
  Sparkles,
  FileText,
  Camera,
  ClipboardList,
  ArrowRight,
  Layers,
} from "lucide-react";

export interface QueueExecutionBlueprint {
  operationalBrief?: string;
  usesMilestones?: boolean;
  deliverablesChecklist?: string[];
  expectedAgentInputs?: Array<{
    field?: string;
    key?: string;
    label: string;
    type: string;
    required?: boolean;
    placeholder?: string;
    options?: string[];
  }>;
  evidenceSlots?: Array<string | { key?: string; label?: string; required?: boolean }>;
}

export interface QueueOffer {
  id: string;
  moduleType: string;
  title: string;
  description?: string | null;
  locationAddress?: string | null;
  priceNgn?: number | string | null;
  agentPayoutNgn?: number | string | null;
  agentTargetHours?: number | null;
  agentId?: string | null;
  formData?: Record<string, any> | null;
  executionBlueprint?: QueueExecutionBlueprint | null;
  milestones?: Array<{
    id: string;
    title: string;
    description?: string | null;
    status?: string;
  }>;
  createdAt: string;
  updatedAt?: string;
  status: string;
}

function getRemainingTurnaround(offer: {
  agentTargetHours?: number | null;
  moduleType?: string;
  createdAt: string;
}): {
  badgeText: string;
  detailValue: string;
  detailSubtext: string;
  textColor: string;
  iconColor: string;
  pillClass: string;
} {
  const totalHours =
    offer.agentTargetHours && offer.agentTargetHours > 0
      ? offer.agentTargetHours
      : offer.moduleType === "PROPERTY_OVERSITE"
        ? 72
        : 24;
  const totalMs = totalHours * 3600 * 1000;
  const createdMs = new Date(offer.createdAt).getTime();
  const deadlineMs = createdMs + totalMs;
  const remainingMs = deadlineMs - Date.now();
  const remainingHours = Math.max(0, Math.ceil(remainingMs / (3600 * 1000)));
  const ratio = totalMs > 0 ? remainingMs / totalMs : 0;

  let textColor = "text-emerald-600 dark:text-emerald-400";
  let iconColor = "text-emerald-500";
  let pillClass = "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";

  if (remainingMs <= 0 || ratio <= 0.2 || remainingHours <= 6) {
    textColor = "text-red-600 dark:text-red-400";
    iconColor = "text-red-500";
    pillClass = "bg-red-500/10 text-red-600 dark:text-red-400";
  } else if (ratio <= 0.5) {
    textColor = "text-orange-500 dark:text-orange-400";
    iconColor = "text-orange-500";
    pillClass = "bg-orange-500/10 text-orange-600 dark:text-orange-400";
  }

  if (remainingMs <= 0) {
    return {
      badgeText: `Due now (${totalHours}h SLA)`,
      detailValue: "Due Immediately",
      detailSubtext: `${totalHours}h turnaround window elapsed`,
      textColor,
      iconColor,
      pillClass,
    };
  }

  if (remainingHours < 24) {
    return {
      badgeText: `${remainingHours}h left`,
      detailValue: `${remainingHours} ${remainingHours === 1 ? "Hour" : "Hours"} Left`,
      detailSubtext: `Counted from task submission (${totalHours}h total)`,
      textColor,
      iconColor,
      pillClass,
    };
  }

  const days = Math.floor(remainingHours / 24);
  const remHrs = remainingHours % 24;
  const formatted =
    remHrs > 0 ? `${days}d ${remHrs}h left` : `${days}d (${remainingHours}h) left`;
  return {
    badgeText: `${remainingHours}h left`,
    detailValue: formatted,
    detailSubtext: `Counted from task submission (${totalHours}h total)`,
    textColor,
    iconColor,
    pillClass,
  };
}

function getAcceptanceWindowStatus(offer: QueueOffer): {
  label: string;
  textColor: string;
  iconColor: string;
  pillClass: string;
} {
  const fd = offer.formData || {};
  const deadlineIso = fd.acceptanceDeadline;
  const fallbackBase = fd.assignedAt || offer.updatedAt || offer.createdAt;
  const windowHrs = typeof fd.acceptanceWindowHours === "number" ? fd.acceptanceWindowHours : 2;
  const totalWindowMs = windowHrs * 60 * 60 * 1000;
  const deadlineMs = deadlineIso
    ? new Date(deadlineIso).getTime()
    : new Date(fallbackBase).getTime() + totalWindowMs;
  const diffMs = deadlineMs - Date.now();
  const ratio = totalWindowMs > 0 ? diffMs / totalWindowMs : 0;

  let textColor = "text-emerald-600 dark:text-emerald-400";
  let iconColor = "text-emerald-500";
  let pillClass = "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";

  if (diffMs <= 0 || ratio <= 0.25) {
    textColor = "text-red-600 dark:text-red-400";
    iconColor = "text-red-500";
    pillClass = "bg-red-500/10 text-red-600 dark:text-red-400";
  } else if (ratio <= 0.55) {
    textColor = "text-orange-500 dark:text-orange-400";
    iconColor = "text-orange-500";
    pillClass = "bg-orange-500/10 text-orange-600 dark:text-orange-400";
  }

  if (diffMs <= 0) {
    return { label: "Window expiring", textColor, iconColor, pillClass };
  }
  const mins = Math.ceil(diffMs / 60000);
  if (mins < 60) {
    return { label: `${mins}m left to accept`, textColor, iconColor, pillClass };
  }
  const hrs = (mins / 60).toFixed(1).replace(/\.0$/, "");
  return { label: `${hrs}h left to accept`, textColor, iconColor, pillClass };
}

export default function AgentQueuePage() {
  const { user } = useAuth();
  const [queueTab, setQueueTab] = useState<"ASSIGNED" | "AVAILABLE">("ASSIGNED");
  const [filter, setFilter] = useState<"ALL" | "HIGHEST" | "SOONEST">("ALL");
  const [offers, setOffers] = useState<QueueOffer[]>([]);
  const [loading, setLoading] = useState(true);

  // Modals state
  const [selectedOffer, setSelectedOffer] = useState<QueueOffer | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isDeclineOpen, setIsDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [isApplyOpen, setIsApplyOpen] = useState(false);
  const [applyPitch, setApplyPitch] = useState("");
  const [isSuccessOpen, setIsSuccessOpen] = useState(false);
  const [confirmedOffer, setConfirmedOffer] = useState<QueueOffer | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const fetchQueue = async () => {
    try {
      setLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/v1/tasks?queue=true&status=PENDING,MATCHED", {
        credentials: "include",
        headers,
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setOffers(json.data);
          const hasAssigned = json.data.some(
            (t: QueueOffer) => t.agentId && t.status === "MATCHED"
          );
          if (!hasAssigned && json.data.length > 0) {
            setQueueTab("AVAILABLE");
          }
        } else {
          setOffers([]);
        }
      }
    } catch (err) {
      console.error("Queue fetch error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQueue();
  }, []);

  const assignedOffers = useMemo(
    () =>
      offers.filter(
        (o) => Boolean(o.agentId) && (o.agentId === user?.id || o.status === "MATCHED")
      ),
    [offers, user?.id]
  );

  const availablePoolOffers = useMemo(
    () => offers.filter((o) => !o.agentId && o.status === "PENDING"),
    [offers]
  );

  const activeList = queueTab === "ASSIGNED" ? assignedOffers : availablePoolOffers;

  const filteredOffers = useMemo(() => {
    return [...activeList].sort((a, b) => {
      const payA = Number(a.agentPayoutNgn ?? a.priceNgn ?? 0);
      const payB = Number(b.agentPayoutNgn ?? b.priceNgn ?? 0);
      if (filter === "HIGHEST") return payB - payA;
      if (filter === "SOONEST")
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return 0;
    });
  }, [activeList, filter]);

  const handleOpenDeclineModal = (offer: QueueOffer, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedOffer(offer);
    setDeclineReason("");
    setIsDetailOpen(false);
    setIsDeclineOpen(true);
  };

  const handleConfirmDecline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOffer || !declineReason.trim()) return;
    setActionLoading(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`/api/v1/tasks/${selectedOffer.id}/respond`, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          action: "REJECT",
          reason: declineReason.trim(),
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setOffers((prev) => prev.filter((o) => o.id !== selectedOffer.id));
        setIsDeclineOpen(false);
        setSelectedOffer(null);
        showToast("Assignment declined. Task returned to open matching pool.");
      } else {
        showToast(json?.error?.message || "Could not decline assignment.");
      }
    } catch {
      showToast("Network error. Could not decline.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleOpenApplyModal = (offer: QueueOffer, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedOffer(offer);
    setApplyPitch("");
    setIsDetailOpen(false);
    setIsApplyOpen(true);
  };

  const handleConfirmApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOffer) return;
    setActionLoading(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`/api/v1/tasks/${selectedOffer.id}/respond`, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          action: "APPLY",
          reason: applyPitch.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setIsApplyOpen(false);
        await fetchQueue();
        showToast("Application submitted to Central Operations!");
      } else {
        showToast(json?.error?.message || "Could not submit application.");
      }
    } catch {
      showToast("Network error. Please try again.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleInitiateAccept = (offer: QueueOffer, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedOffer(offer);
    setIsDetailOpen(false);
    setIsConfirmOpen(true);
  };

  const handleConfirmAccept = async () => {
    if (!selectedOffer) return;
    setActionLoading(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`/api/v1/tasks/${selectedOffer.id}/respond`, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ action: "ACCEPT" }),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        setConfirmedOffer(selectedOffer);
        setOffers((prev) => prev.filter((o) => o.id !== selectedOffer.id));
        setIsConfirmOpen(false);
        setIsSuccessOpen(true);
      } else {
        showToast(json?.error?.message || "Could not accept task.");
      }
    } catch {
      showToast("Network error. Please try again.");
    } finally {
      setActionLoading(false);
    }
  };

  const [detailLoading, setDetailLoading] = useState(false);

  const openDetail = async (offer: QueueOffer) => {
    setSelectedOffer(offer);
    setIsDetailOpen(true);
    try {
      setDetailLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`/api/v1/tasks/${offer.id}`, {
        credentials: "include",
        headers,
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          setSelectedOffer((prev) =>
            prev && prev.id === offer.id ? { ...prev, ...json.data } : prev
          );
        }
      }
    } catch {
      // Fall back to list payload
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-4 max-w-full pb-24 sm:pb-12">
      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-[var(--bg-card)] text-[var(--text-heading)] border border-[var(--border-color)] font-semibold text-xs px-4 py-2.5 rounded-lg shadow-2xl flex items-center gap-2 backdrop-blur-md animate-in fade-in slide-in-from-top-4 duration-200">
          <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ── 1. Unified Agent Top Navigation Bar ── */}
      <AgentTopNav
        title="Dispatch Queue"
        subtitle="Direct task invitations & open corridor pool"
      />

      {/* ── 2. Primary 2-Tab Switcher: Assigned to You vs Available Tasks ── */}
      <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)]">
        <button
          type="button"
          onClick={() => setQueueTab("ASSIGNED")}
          className={`py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            queueTab === "ASSIGNED"
              ? "bg-[var(--primary)] text-white shadow-xs"
              : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
          }`}
        >
          <UserCheck className="w-4 h-4" />
          <span>Assigned to You</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
              queueTab === "ASSIGNED"
                ? "bg-white/20 text-white"
                : "bg-[var(--bg-secondary)] text-[var(--text-heading)]"
            }`}
          >
            {assignedOffers.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setQueueTab("AVAILABLE")}
          className={`py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            queueTab === "AVAILABLE"
              ? "bg-[var(--primary)] text-white shadow-xs"
              : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Available Tasks</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
              queueTab === "AVAILABLE"
                ? "bg-white/20 text-white"
                : "bg-[var(--bg-secondary)] text-[var(--text-heading)]"
            }`}
          >
            {availablePoolOffers.length}
          </span>
        </button>
      </div>

      {/* ── 3. Sort Filter Pills Row ── */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        <button
          type="button"
          onClick={() => setFilter("ALL")}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
            filter === "ALL"
              ? "bg-[var(--text-heading)] text-[var(--bg-card)] shadow-xs"
              : "bg-[var(--bg-card)] text-[var(--text-heading)] hover:bg-[var(--bg-secondary)] border border-[var(--border-color)]"
          }`}
        >
          All ({activeList.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter("HIGHEST")}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
            filter === "HIGHEST"
              ? "bg-[var(--text-heading)] text-[var(--bg-card)] shadow-xs"
              : "bg-[var(--bg-card)] text-[var(--text-heading)] hover:bg-[var(--bg-secondary)] border border-[var(--border-color)]"
          }`}
        >
          Highest pay
        </button>
        <button
          type="button"
          onClick={() => setFilter("SOONEST")}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
            filter === "SOONEST"
              ? "bg-[var(--text-heading)] text-[var(--bg-card)] shadow-xs"
              : "bg-[var(--bg-card)] text-[var(--text-heading)] hover:bg-[var(--bg-secondary)] border border-[var(--border-color)]"
          }`}
        >
          Earliest
        </button>
      </div>

      {/* ── 4. Offers List ── */}
      {loading ? (
        <div className="flex flex-col items-center justify-center min-h-[260px] gap-2">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--primary)]" />
          <p className="text-xs text-[var(--text-muted)]">Scanning active dispatch corridors...</p>
        </div>
      ) : filteredOffers.length === 0 ? (
        <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[var(--primary-light)] text-[var(--primary)] flex items-center justify-center mx-auto">
            <Inbox className="w-6 h-6" />
          </div>
          <h3 className="text-[var(--text-heading)] font-bold text-sm">
            {queueTab === "ASSIGNED"
              ? "No direct task invitations right now"
              : "No unassigned tasks in the open pool"}
          </h3>
          <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto leading-relaxed">
            {queueTab === "ASSIGNED"
              ? "When Central Operations assigns a task directly to you, it will appear here with a 2-hour acceptance window. Check the Available Tasks tab to apply for open missions."
              : "New unassigned inspection tasks matching your coverage corridor will appear here in real time."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOffers.map((offer) => {
            const isDirectAssignment = Boolean(offer.agentId);
            const payout = Number(offer.agentPayoutNgn ?? offer.priceNgn ?? 10000);
            const turnaround = getRemainingTurnaround(offer);
            const acceptanceStatus = getAcceptanceWindowStatus(offer);
            const hasApplied =
              Array.isArray(offer.formData?.applications) &&
              offer.formData.applications.some((a: any) => a?.agentId === user?.id);

            return (
              <div
                key={offer.id}
                onClick={() => openDetail(offer)}
                className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 sm:p-5 space-y-3 transition-all hover:border-[var(--text-muted)]/40 shadow-xs cursor-pointer group"
              >
                {/* Top Row: Task Type + Remaining Turnaround + Acceptance Window */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="bg-[var(--bg-secondary)] text-[var(--text-heading)] border border-[var(--border-color)] text-xs px-2.5 py-1 rounded-md font-semibold">
                      {getModuleName(offer.moduleType)}
                    </span>
                    <span
                      className={`text-xs px-2.5 py-1 rounded-md flex items-center gap-1.5 font-semibold ${turnaround.pillClass}`}
                    >
                      <Clock className={`w-3.5 h-3.5 shrink-0 ${turnaround.iconColor}`} />
                      <span>Turnaround: {turnaround.badgeText}</span>
                    </span>
                  </div>

                  {isDirectAssignment ? (
                    <span
                      className={`text-xs px-2.5 py-1 rounded-md flex items-center gap-1 font-semibold ${acceptanceStatus.pillClass}`}
                    >
                      <Clock className={`w-3.5 h-3.5 ${acceptanceStatus.iconColor}`} />
                      <span>{acceptanceStatus.label}</span>
                    </span>
                  ) : (
                    <span className="text-xs text-[var(--text-muted)] font-medium">
                      Posted {formatTimeAgo(offer.createdAt)}
                    </span>
                  )}
                </div>

                {/* Title & Summary */}
                <div>
                  <h3 className="text-base font-bold text-[var(--text-heading)] leading-snug group-hover:text-[var(--primary)] transition-colors">
                    {stripTaskModulePrefix(offer.title)}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed mt-1 line-clamp-2">
                    {offer.executionBlueprint?.operationalBrief ||
                      offer.description ||
                      "Field verification, boundary assessment and geo-tagged audit report required."}
                  </p>
                </div>

                {/* Location */}
                <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] pt-0.5">
                  <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                  <span className="truncate font-medium text-[var(--text-heading)]">
                    {offer.locationAddress || "Coverage LGA Verified"}
                  </span>
                </div>

                {/* Bottom Bar: Payout + View Task CTA */}
                <div className="flex items-center justify-between pt-3 border-t border-[var(--border-color)] gap-3">
                  <div>
                    <span className="block text-[11px] text-[var(--text-muted)]">
                      Payout
                    </span>
                    <span className="text-base font-bold text-[var(--primary)]">
                      {formatCurrency(payout)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {!isDirectAssignment && hasApplied && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-heading)] text-xs font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--primary)]" />
                        <span>Applied</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openDetail(offer);
                      }}
                      className="px-4 py-2 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                    >
                      <span>View Task</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── MODAL 1: Task Detail Sheet ── */}
      {isDetailOpen && selectedOffer && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setIsDetailOpen(false)}
        >
          <div
            className="bg-[var(--bg-card)] border-t sm:border border-[var(--border-color)] w-full max-w-[620px] rounded-t-2xl sm:rounded-xl p-5 pb-8 sm:pb-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header: Task Type + Close */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-color)]">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="bg-[var(--bg-secondary)] text-[var(--text-heading)] border border-[var(--border-color)] text-xs px-3 py-1 rounded-md font-semibold">
                  {getModuleName(selectedOffer.moduleType)}
                </span>
                {selectedOffer.executionBlueprint?.usesMilestones && (
                  <span className="bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-[var(--border-color)] text-[11px] px-2.5 py-1 rounded-md font-medium flex items-center gap-1">
                    <Layers className="w-3 h-3 text-[var(--primary)]" />
                    <span>Milestones</span>
                  </span>
                )}
                {detailLoading && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--primary)]" />
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsDetailOpen(false)}
                className="p-1.5 rounded-lg bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Title & Acceptance Window */}
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-[var(--text-heading)] leading-snug">
                {stripTaskModulePrefix(selectedOffer.title)}
              </h2>
              {selectedOffer.agentId &&
                (() => {
                  const acceptanceStatus = getAcceptanceWindowStatus(selectedOffer);
                  return (
                    <div className="px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-between text-xs">
                      <span className="text-[var(--text-muted)] flex items-center gap-1.5">
                        <Clock className={`w-3.5 h-3.5 shrink-0 ${acceptanceStatus.iconColor}`} />
                        <span>Response window:</span>
                      </span>
                      <span className={`font-bold ${acceptanceStatus.textColor}`}>
                        {acceptanceStatus.label}
                      </span>
                    </div>
                  );
                })()}
            </div>

            {/* Key Decision Metrics: Payout & Target Turnaround */}
            {(() => {
              const turnaround = getRemainingTurnaround(selectedOffer);
              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-[var(--bg-secondary)] borderborder-[var(--bg-card)] rounded-xl p-3.5 flex flex-col justify-between">
                    <span className="text-xs text-[var(--text-muted)] font-medium">
                      Payout
                    </span>
                    <span className="text-2xl font-bold text-[var(--primary)] mt-1">
                      {formatCurrency(
                        Number(selectedOffer.agentPayoutNgn ?? selectedOffer.priceNgn ?? 10000)
                      )}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Released to wallet upon QA approval
                    </span>
                  </div>

                  <div className="bg-[var(--bg-card)] borderborder-[var(--border-color)] rounded-xl p-3.5 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[var(--text-muted)] font-medium">
                        Target Turnaround
                      </span>
                      <Clock className={`w-3.5 h-3.5 ${turnaround.iconColor}`} />
                    </div>
                    <span className={`text-xl font-bold mt-1 ${turnaround.textColor}`}>
                      {turnaround.detailValue}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {turnaround.detailSubtext}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Location & Task Type */}
            <div className="p-3.5 rounded-xl bg-[var(--bg-card)] borderborder-[var(--border-color)] space-y-2 text-xs">
              <div className="flex items-start justify-between gap-3">
                <span className="text-[var(--text-muted)] shrink-0 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[var(--primary)]" />
                  <span>Location:</span>
                </span>
                <span className="font-semibold text-[var(--text-heading)] text-right break-words">
                  {selectedOffer.locationAddress || "Coverage LGA Verified"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--border-color)]">
                <span className="text-[var(--text-muted)]">Task Type:</span>
                <span className="font-semibold text-[var(--text-heading)]">
                  {getModuleName(selectedOffer.moduleType)}
                </span>
              </div>
            </div>

            {/* Task Brief */}
            <div className="p-3.5 rounded-xl bg-[var(--bg-card)] borderborder-[var(--border-color)] space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-heading)]">
                <FileText className="w-3.5 h-3.5 text-[var(--primary)]" />
                <span>Task Brief</span>
              </div>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed whitespace-pre-line">
                {selectedOffer.executionBlueprint?.operationalBrief ||
                  selectedOffer.description ||
                  "Conduct an accredited physical site visit, verify all boundary and compliance parameters, and upload geo-tagged photo evidence."}
              </p>
            </div>

            {/* Deliverables */}
            {Array.isArray(selectedOffer.executionBlueprint?.deliverablesChecklist) &&
              selectedOffer.executionBlueprint!.deliverablesChecklist!.length > 0 && (
                <div className="p-3.5 rounded-xl bg-[var(--bg-card)] borderborder-[var(--border-color)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-heading)]">
                      <ClipboardList className="w-3.5 h-3.5 text-[var(--primary)]" />
                      <span>Deliverables</span>
                    </span>
                    {/* <span className="text-[11px] text-[var(--text-muted)]">
                      {selectedOffer.executionBlueprint!.deliverablesChecklist!.length} items
                    </span> */}
                  </div>
                  <ul className="space-y-1.5">
                    {selectedOffer.executionBlueprint!.deliverablesChecklist!.map(
                      (item, idx) => (
                        <li
                          key={idx}
                          className="text-xs text-[var(--text-heading)] flex items-start gap-2 bg-[var(--bg-card)] p-2.5 roundedlg border-b border-[var(--border-color)]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--primary)] shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      )
                    )}
                  </ul>
                </div>
              )}

            {/* Required Photos / Documents */}
            {Array.isArray(selectedOffer.executionBlueprint?.evidenceSlots) &&
              selectedOffer.executionBlueprint!.evidenceSlots!.length > 0 && (
                <div className="p-3.5 rounded-xl bg-[var(--bg-card)] borderborder-[var(--border-color)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-heading)]">
                      <Camera className="w-3.5 h-3.5 text-[var(--primary)]" />
                      <span>Required Photos / Documents</span>
                    </span>
                    {/* <span className="text-[11px] text-[var(--text-muted)]">
                      {selectedOffer.executionBlueprint!.evidenceSlots!.length} items
                    </span> */}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedOffer.executionBlueprint!.evidenceSlots!.map((slot, idx) => {
                      const slotLabel =
                        typeof slot === "string"
                          ? slot
                          : slot?.label || slot?.key || `Slot ${idx + 1}`;
                      return (
                        <span
                          key={`${slotLabel}-${idx}`}
                          className="px-2.5 py-1 rounded-md bg-[var(--bg-card)] border border-[var(--border-color)] text-xs font-medium text-[var(--text-heading)]"
                        >
                          {slotLabel}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

            {/* Milestones Breakdown (if present) */}
            {Array.isArray(selectedOffer.milestones) && selectedOffer.milestones.length > 0 && (
              <div className="p-3.5 rounded-xl bg-[var(--bg-card)] borderborder-[var(--border-color)] space-y-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-heading)]">
                  <Layers className="w-3.5 h-3.5 text-[var(--primary)]" />
                  <span>Milestones ({selectedOffer.milestones.length})</span>
                </span>
                <div className="space-y-1.5">
                  {selectedOffer.milestones.map((m, idx) => (
                    <div
                      key={m.id || idx}
                      className="p-2.5 rounded-lg bg-[var(--bg-card)] border-b border-[var(--border-color)] text-xs space-y-0.5"
                    >
                      <div className="font-bold text-[var(--text-heading)]">
                        {idx + 1}. {m.title}
                      </div>
                      {m.description && (
                        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                          {m.description}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Decision Action Footer */}
            {selectedOffer.agentId ? (
              <div className="flex items-center gap-3 pt-3 border-t border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={(e) => handleOpenDeclineModal(selectedOffer, e)}
                  className="flex-1 py-3 rounded-lg bg-[var(--bg-secondary)] hover:bg-red-500/10 hover:text-red-500 text-[var(--text-heading)] text-xs font-bold border border-[var(--border-color)] transition-colors cursor-pointer"
                >
                  Decline
                </button>
                <button
                  type="button"
                  onClick={(e) => handleInitiateAccept(selectedOffer, e)}
                  className="flex-1 py-3 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  Accept Task
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3 pt-3 border-t border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={() => setIsDetailOpen(false)}
                  className="flex-1 py-3 rounded-lg bg-[var(--bg-secondary)] text-[var(--text-heading)] text-xs font-semibold border border-[var(--border-color)] cursor-pointer"
                >
                  Close
                </button>
                {Array.isArray(selectedOffer.formData?.applications) &&
                selectedOffer.formData.applications.some((a: any) => a?.agentId === user?.id) ? (
                  <span className="flex-1 py-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-heading)] text-xs font-bold flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[var(--primary)]" />
                    <span>Applied</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => handleOpenApplyModal(selectedOffer, e)}
                    className="flex-1 py-3 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Apply for Task</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── MODAL 2: Accept Confirmation Dialog ── */}
      {isConfirmOpen && selectedOffer && (
        <div
          className="fixed inset-0 z-[80] bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setIsConfirmOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--bg-card)] w-full max-w-md rounded-t-2xl sm:rounded-2xl p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-[var(--text-heading)] leading-snug">
                  Accept Task Assignment
                </h3>
                <p className="text-[13px] text-[var(--text-muted)] mt-0.5 truncate">
                  {stripTaskModulePrefix(selectedOffer.title)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsConfirmOpen(false)}
                className="w-8 h-8 rounded-lg bg-[var(--bg-secondary)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-heading)] shrink-0 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Terms & Conditions */}
            <div className="rounded-xl bg-[var(--bg-secondary)]/80 p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)]">
                Assignment Terms &amp; Conditions
              </p>
              <ul className="space-y-2.5 text-[13px] text-[var(--text-body)] leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[var(--text-heading)]">Authentic Evidence:</strong> All photos, findings, and data submitted must be original, unedited, and gathered directly for this task.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[var(--text-heading)]">Turnaround &amp; Updates:</strong> Complete required stages within the target turnaround window and send timely updates when needed.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[var(--text-heading)]">Confidentiality:</strong> Keep property and client details strictly confidential. All communication must stay within Oversite.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[var(--text-heading)]">QA &amp; Payout:</strong> Payout is released to your wallet once your submission passes Oversite QA review.
                  </span>
                </li>
              </ul>
            </div>

            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              By clicking <strong className="text-[var(--text-heading)]">Agree &amp; Accept Task</strong>, you confirm that you have read and agree to these terms and conditions.
            </p>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsConfirmOpen(false)}
                className="flex-1 py-3 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--border-color)]/50 text-[13px] font-semibold text-[var(--text-heading)] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmAccept}
                disabled={actionLoading}
                className="flex-[1.4] py-3 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[13px] font-bold text-white cursor-pointer flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Agree & Accept Task"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 3: Decline with Reason Dialog ── */}
      {isDeclineOpen && selectedOffer && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setIsDeclineOpen(false)}
        >
          <form
            onSubmit={handleConfirmDecline}
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--bg-card)] border-t sm:border border-[var(--border-color)] w-full max-w-md rounded-t-2xl sm:rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--text-heading)]">
                Decline Direct Assignment
              </h3>
              <button
                type="button"
                onClick={() => setIsDeclineOpen(false)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Please state why you are declining{" "}
              <strong className="text-[var(--text-heading)]">{selectedOffer.title}</strong> so Central Operations can reassign it immediately.
            </p>
            <textarea
              required
              rows={3}
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              placeholder="e.g. Currently on another site outside this LGA corridor / Scheduling conflict..."
              className="w-full p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
            />
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsDeclineOpen(false)}
                className="flex-1 py-2.5 rounded-lg border border-[var(--border-color)] text-xs font-semibold text-[var(--text-heading)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionLoading || !declineReason.trim()}
                className="flex-1 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-bold text-white cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Submit & Decline"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── MODAL 4: Apply for Available Task Dialog ── */}
      {isApplyOpen && selectedOffer && (
        <div
          className="fixed inset-0 z-[80] bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setIsApplyOpen(false)}
        >
          <form
            onSubmit={handleConfirmApply}
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--bg-card)] w-full max-w-md rounded-t-2xl sm:rounded-2xl p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-[var(--text-heading)] leading-snug">
                  Apply for Task
                </h3>
                <p className="text-[13px] text-[var(--text-muted)] mt-0.5 truncate">
                  {stripTaskModulePrefix(selectedOffer.title)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsApplyOpen(false)}
                className="w-8 h-8 rounded-lg bg-[var(--bg-secondary)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-heading)] shrink-0 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Terms & Conditions */}
            <div className="rounded-xl bg-[var(--bg-secondary)]/80 p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)]">
                Assignment Terms &amp; Conditions
              </p>
              <ul className="space-y-2.5 text-[13px] text-[var(--text-body)] leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[var(--text-heading)]">Authentic Evidence:</strong> All photos, findings, and data submitted must be original, unedited, and gathered directly for this task.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[var(--text-heading)]">Turnaround &amp; Updates:</strong> Complete required stages within the target turnaround window and send timely updates when needed.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[var(--text-heading)]">Confidentiality:</strong> Keep property and client details strictly confidential. All communication must stay within Oversite.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[var(--text-heading)]">QA &amp; Payout:</strong> Payout is released to your wallet once your submission passes Oversite QA review.
                  </span>
                </li>
              </ul>
            </div>

            {/* Optional Note */}
            <div className="space-y-1.5">
              <label className="block text-[13px] font-semibold text-[var(--text-heading)]">
                Note to Operations{" "}
                <span className="font-normal text-[var(--text-muted)]">(Optional)</span>
              </label>
              <textarea
                rows={2}
                value={applyPitch}
                onChange={(e) => setApplyPitch(e.target.value)}
                placeholder="Share your proximity, availability, or any relevant note..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-sm text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)] resize-none"
              />
            </div>

            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              By submitting this application, you confirm that you have read and agree to the Assignment Terms &amp; Conditions above.
            </p>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsApplyOpen(false)}
                className="flex-1 py-3 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--border-color)]/50 text-[13px] font-semibold text-[var(--text-heading)] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionLoading}
                className="flex-[1.4] py-3 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[13px] font-bold text-white cursor-pointer flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Agree & Submit Application"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── MODAL 5: Success Dialog ── */}
      {isSuccessOpen && confirmedOffer && (
        <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[var(--bg-card)] border-t sm:border border-[var(--border-color)] w-full max-w-sm rounded-t-2xl sm:rounded-xl p-6 text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto">
              <Check className="w-6 h-6 stroke-[3]" />
            </div>
            <h3 className="text-base font-bold text-[var(--text-heading)]">Task Accepted!</h3>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              &quot;{confirmedOffer.title}&quot; is now in your Active Tasks and scheduled on your calendar.
            </p>
            <div className="pt-2">
              <Link
                href={`/agent/tasks/${confirmedOffer.id}`}
                className="w-full py-3 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-xs font-bold text-white transition-colors shadow-xs inline-block"
              >
                Open Active Task
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
