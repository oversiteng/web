"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, AlertCircle } from "lucide-react";
import { CreditOrderSummaryCard } from "@/components/tasks/CreditOrderSummaryCard";

interface DocumentProcessingDraft {
  documentType: string;
  deliveryDateTime?: string;
  nameOnDocument: string;
  documentDetails?: string;
}

export default function DocumentProcessingReviewPage() {
  const router = useRouter();
  const [draft, setDraft] = useState<DocumentProcessingDraft | null>(null);
  const [creditsRequired, setCreditsRequired] = useState(60);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsTopUp, setNeedsTopUp] = useState(false);
  const [submittedTaskId, setSubmittedTaskId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("oversite_document_processing_draft");
      if (raw) {
        setDraft(JSON.parse(raw));
      } else {
        router.replace("/document-processing/new");
      }
    } catch {
      router.replace("/document-processing/new");
    }
  }, [router]);

  const formattedDelivery = (() => {
    if (!draft?.deliveryDateTime) return "Standard turnaround";
    const d = new Date(draft.deliveryDateTime);
    if (Number.isNaN(d.getTime())) return draft.deliveryDateTime;
    return `${d.toLocaleDateString("en-GB")} at ${d.toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    })}`;
  })();

  const handleConfirm = async () => {
    if (!draft || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    setNeedsTopUp(false);

    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/v1/tasks", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          moduleType: "DOCUMENT_PROCESSING",
          title: draft.documentType,
          description: [
            `Document Type: ${draft.documentType}`,
            `Name on Document: ${draft.nameOnDocument}`,
            `Expected Delivery: ${formattedDelivery}`,
            draft.documentDetails ? `Details: ${draft.documentDetails}` : null,
          ]
            .filter(Boolean)
            .join("\n"),
          requestedDeliveryDate: draft.deliveryDateTime
            ? new Date(draft.deliveryDateTime).toISOString()
            : undefined,
          formData: {
            documentType: draft.documentType,
            nameOnDocument: draft.nameOnDocument,
            fulfillmentDate: draft.deliveryDateTime || null,
            documentDetails: draft.documentDetails || "",
            creditsRequired,
          },
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        if (res.status === 402 || json?.error?.code === "INSUFFICIENT_CREDITS") {
          setNeedsTopUp(true);
        }
        setErrorMsg(
          json?.error?.message || "Could not submit your document request. Please try again."
        );
        return;
      }

      sessionStorage.removeItem("oversite_document_processing_draft");
      setSubmittedTaskId(json.data?.id || null);
    } catch {
      setErrorMsg("Network error. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submittedTaskId) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-5">
        <div className="w-16 h-16 rounded-full bg-[var(--primary)]/15 text-[var(--primary)] flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-9 h-9" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-[var(--text-heading)]">
            Document Request Submitted
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            {creditsRequired} Credits reserved. Your request is now queued for operations review and registry processing.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
          <Link
            href="/document-processing"
            className="px-6 py-3 rounded-full bg-[var(--primary)] text-white text-sm font-bold"
          >
            View Document Requests
          </Link>
          <Link
            href={`/dashboard/tasks/${submittedTaskId}`}
            className="px-6 py-3 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-heading)] text-sm font-semibold"
          >
            Track Task
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto min-h-[calc(100dvh-150px)] md:min-h-[calc(100vh-80px)] flex flex-col justify-between px-4 sm:px-6 py-4">
      <div className="space-y-4">
        {/* Header */}
        <div className="relative flex items-center justify-center py-2">
          <button
            type="button"
            onClick={() => router.push("/document-processing/new")}
            aria-label="Back to form"
            className="absolute left-0 p-2 -ml-2 text-[var(--text-heading)] hover:opacity-75 transition-opacity cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-[17px] sm:text-[18px] font-bold tracking-tight">
            Order review
          </h1>
        </div>

        {/* Summary Card */}
        <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-color)] p-5 shadow-xs space-y-3.5 text-[13.5px]">
          <div className="flex items-center justify-between gap-4">
            <span className="text-[var(--text-muted)]">Task</span>
            <span className="font-semibold text-[var(--text-heading)] text-right">
              Document Processing
            </span>
          </div>
          <div className="border-b border-[var(--border-color)]/60" />

          <div className="flex items-center justify-between gap-4">
            <span className="text-[var(--text-muted)]">Document Type</span>
            <span className="font-semibold text-[var(--text-heading)] text-right">
              {draft?.documentType || "—"}
            </span>
          </div>
          <div className="border-b border-[var(--border-color)]/60" />

          <div className="flex items-center justify-between gap-4">
            <span className="text-[var(--text-muted)]">Name on Document</span>
            <span className="font-semibold text-[var(--text-heading)] text-right">
              {draft?.nameOnDocument || "—"}
            </span>
          </div>
          <div className="border-b border-[var(--border-color)]/60" />

          <div className="flex items-center justify-between gap-4">
            <span className="text-[var(--text-muted)]">Fulfillment Date</span>
            <span className="font-semibold text-[var(--text-heading)] text-right">
              {formattedDelivery}
            </span>
          </div>
          <div className="border-b border-[var(--border-color)]/60" />

          <div className="flex items-start justify-between gap-4">
            <span className="text-[var(--text-muted)] shrink-0">Registry Scope</span>
            <span className="font-semibold text-[var(--text-heading)] text-right">
              High Court / Lands Registry / Gazette Registry
            </span>
          </div>
          <div className="border-b border-[var(--border-color)]/60" />

          <div className="flex items-start justify-between gap-4">
            <span className="text-[var(--text-muted)] shrink-0">Deliverable</span>
            <span className="font-semibold text-[var(--text-heading)] text-right">
              Certified stamped document copy added to Document Vault
            </span>
          </div>
        </div>

        {/* Credits-Only Cost Summary */}
        <CreditOrderSummaryCard
          moduleType="DOCUMENT_PROCESSING"
          fallbackCredits={60}
          onCreditsLoaded={({ creditsRequired: cr }) => setCreditsRequired(cr)}
        />
      </div>

      {/* Bottom Sticky CTA */}
      <div className="sticky bottom-[68px] md:bottom-0 z-40 bg-[var(--bg-body)]/95 backdrop-blur-md pt-4 pb-4 mt-6 border-t border-[var(--border-color)] -mx-4 sm:-mx-6 px-4 sm:px-6 space-y-3">
        {errorMsg && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-500 space-y-2">
            <div className="flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            {needsTopUp && (
              <Link
                href="/billing/plans"
                className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[var(--primary)] text-white font-bold text-xs"
              >
                Buy Credits →
              </Link>
            )}
          </div>
        )}

        <button
          type="button"
          disabled={isSubmitting || !draft}
          onClick={handleConfirm}
          className="w-full py-4 rounded-full bg-[#85e19e] hover:bg-[#74d38e] text-zinc-950 font-bold text-[15px] sm:text-[16px] transition-all shadow-md cursor-pointer disabled:opacity-50 active:scale-[0.98]"
        >
          {isSubmitting ? "Reserving credits..." : `Confirm & Reserve ${creditsRequired} Credits`}
        </button>
      </div>
    </div>
  );
}
