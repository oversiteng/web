"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Coins, Loader2, XCircle } from "lucide-react";

interface PendingCreditQuote {
  previousModuleType?: string;
  proposedModuleType?: string;
  proposedModuleLabel?: string;
  previousCredits?: number;
  proposedCredits: number;
  creditDelta?: number;
  revisedTitle?: string;
  revisedDescription?: string;
  revisedLocationAddress?: string | null;
  explanation?: string;
  status: string;
}

interface ClientCreditQuoteBannerProps {
  taskId: string;
  pendingQuote?: PendingCreditQuote | null;
  onResponded?: () => void;
}

export function ClientCreditQuoteBanner({
  taskId,
  pendingQuote,
  onResponded,
}: ClientCreditQuoteBannerProps) {
  const [submitting, setSubmitting] = useState<"ACCEPT" | "DECLINE" | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsTopUp, setNeedsTopUp] = useState(false);

  if (!pendingQuote || pendingQuote.status !== "AWAITING_CLIENT_APPROVAL") {
    return null;
  }

  const handleRespond = async (action: "ACCEPT" | "DECLINE") => {
    setSubmitting(action);
    setErrorMsg(null);
    setNeedsTopUp(false);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`/api/v1/tasks/${taskId}/credit-quote/respond`, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        onResponded?.();
      } else {
        if (res.status === 402 || json?.error?.code === "INSUFFICIENT_CREDITS") {
          setNeedsTopUp(true);
        }
        setErrorMsg(json?.error?.message || "Could not process your response.");
      }
    } catch {
      setErrorMsg("Network error. Please try again.");
    } finally {
      setSubmitting(null);
    }
  };

  const delta = Number(pendingQuote.creditDelta || 0);

  return (
    <div className="rounded-2xl bg-[var(--bg-card)] border-2 border-[var(--primary)]/50 p-4 sm:p-5 space-y-3 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[var(--primary)]/15 text-[var(--primary)] flex items-center justify-center shrink-0">
            <Coins className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
              Scope &amp; Credit Update Required
            </p>
            <h3 className="text-sm font-bold text-[var(--text-heading)]">
              {pendingQuote.proposedModuleLabel || pendingQuote.proposedModuleType} ·{" "}
              {pendingQuote.proposedCredits} Credits
            </h3>
          </div>
        </div>
        {delta !== 0 && (
          <span className="px-2.5 py-1 rounded-full bg-[var(--primary)]/10 text-[var(--primary)] text-[11px] font-bold shrink-0">
            {delta > 0 ? `+${delta} Credits` : `${delta} Credits`}
          </span>
        )}
      </div>

      {pendingQuote.explanation && (
        <p className="text-xs text-[var(--text-muted)] leading-relaxed bg-[var(--bg-secondary)] p-3 rounded-xl">
          {pendingQuote.explanation}
        </p>
      )}

      {(pendingQuote.revisedTitle || pendingQuote.revisedLocationAddress || pendingQuote.revisedDescription) && (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 p-3 space-y-1.5 text-xs">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Reviewed Scope Details
          </p>
          {pendingQuote.revisedTitle && (
            <p className="text-[var(--text-heading)]">
              <span className="text-[var(--text-muted)]">Title: </span>
              <span className="font-semibold">{pendingQuote.revisedTitle}</span>
            </p>
          )}
          {pendingQuote.revisedLocationAddress && (
            <p className="text-[var(--text-heading)]">
              <span className="text-[var(--text-muted)]">Location: </span>
              <span className="font-semibold">{pendingQuote.revisedLocationAddress}</span>
            </p>
          )}
          {pendingQuote.revisedDescription && (
            <p className="text-[var(--text-muted)] whitespace-pre-line">
              {pendingQuote.revisedDescription}
            </p>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-500/10 text-red-500 text-xs flex flex-col gap-2">
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          {needsTopUp && (
            <Link
              href="/billing/plans"
              className="inline-flex items-center justify-center px-3 py-2 rounded-lg bg-[var(--primary)] text-white font-bold text-xs w-fit"
            >
              Top Up Credit Pack →
            </Link>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <button
          type="button"
          disabled={Boolean(submitting)}
          onClick={() => handleRespond("ACCEPT")}
          className="flex-1 py-2.5 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {submitting === "ACCEPT" ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5" />
          )}
          <span>Accept ({pendingQuote.proposedCredits} Credits)</span>
        </button>

        <button
          type="button"
          disabled={Boolean(submitting)}
          onClick={() => handleRespond("DECLINE")}
          className="py-2.5 px-4 rounded-full bg-[var(--bg-secondary)] hover:bg-red-500/10 text-red-500 border border-[var(--border-color)] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {submitting === "DECLINE" ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <XCircle className="w-3.5 h-3.5" />
          )}
          <span>Decline &amp; Refund 100%</span>
        </button>
      </div>
    </div>
  );
}
