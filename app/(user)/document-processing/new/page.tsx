"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronDown, Calendar, User, Check } from "lucide-react";

const DOCUMENT_TYPES = [
  "Lost Document Replacement",
  "Property Documents",
  "Building Documents",
  "Bank Documents",
  "Tax Documentation",
  "Newspaper Publication",
  "State of Origin Modification",
  "Name Change",
  "Affidavits",
  "Others",
];

function getDefaultDeliveryValue(): string {
  const d = new Date(Date.now() + 72 * 60 * 60 * 1000);
  d.setHours(14, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function NewDocumentRequestPage() {
  const router = useRouter();
  const [documentType, setDocumentType] = useState("");
  const [deliveryDateTime, setDeliveryDateTime] = useState(getDefaultDeliveryValue);
  const [nameOnDocument, setNameOnDocument] = useState("");
  const [documentDetails, setDocumentDetails] = useState("");
  const [typeDrawerOpen, setTypeDrawerOpen] = useState(false);

  const canContinue = Boolean(documentType && nameOnDocument.trim().length >= 2);

  const handleContinue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canContinue) return;

    const draft = {
      documentType,
      deliveryDateTime,
      nameOnDocument: nameOnDocument.trim(),
      documentDetails: documentDetails.trim(),
    };
    sessionStorage.setItem("oversite_document_processing_draft", JSON.stringify(draft));
    router.push("/document-processing/review");
  };

  return (
    <div className="bg-[var(--bg-body)] min-h-[calc(100dvh-150px)] md:min-h-[calc(100vh-80px)] text-[var(--text-heading)]">
      <form
        onSubmit={handleContinue}
        className="max-w-xl mx-auto min-h-[calc(100dvh-150px)] md:min-h-[calc(100vh-80px)] flex flex-col justify-between px-4 sm:px-6 py-4"
      >
        <div className="space-y-5">
          {/* Header */}
          <div className="relative flex items-center justify-center py-2">
            <button
              type="button"
              onClick={() => router.push("/document-processing")}
              aria-label="Back to document processing"
              className="absolute left-0 p-2 -ml-2 text-[var(--text-heading)] hover:opacity-75 transition-opacity cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-[17px] sm:text-[18px] font-bold tracking-tight">
              New Document Request
            </h1>
          </div>

          {/* Intro */}
          <div className="space-y-1">
            <h2 className="text-[22px] font-bold text-[var(--text-heading)] tracking-tight">
              Document Intake Form
            </h2>
            <p className="text-[13px] text-[var(--text-muted)] leading-relaxed">
              Submit requests for document replacement, affidavits, newspaper publications, and official registry filings.
            </p>
          </div>

          {/* Document Type */}
          <div className="space-y-2">
            <label className="block text-[13.5px] font-semibold text-[var(--text-heading)]">
              Document Type
            </label>
            <button
              type="button"
              onClick={() => setTypeDrawerOpen(true)}
              className="w-full bg-[var(--bg-card)] rounded-[18px] px-4 py-3.5 flex items-center justify-between text-[14px] text-left cursor-pointer border border-[var(--border-color)] hover:border-[var(--primary)]/50 transition-all shadow-xs"
            >
              <span
                className={
                  documentType
                    ? "text-[var(--text-heading)] font-medium"
                    : "text-[var(--text-muted)]"
                }
              >
                {documentType || "Select document category"}
              </span>
              <ChevronDown className="w-5 h-5 text-[var(--text-muted)] shrink-0" />
            </button>
          </div>

          {/* Earliest Expected Time of Delivery */}
          <div className="space-y-2">
            <label className="block text-[13.5px] font-semibold text-[var(--text-heading)]">
              Earliest Expected Time of Delivery
            </label>
            <div className="relative flex items-center bg-[var(--bg-card)] rounded-[18px] px-4 py-3 border border-[var(--border-color)] focus-within:border-[var(--primary)] transition-all shadow-xs">
              <Calendar className="w-4 h-4 text-[var(--primary)] shrink-0 mr-3" />
              <input
                type="datetime-local"
                value={deliveryDateTime}
                onChange={(e) => setDeliveryDateTime(e.target.value)}
                className="w-full bg-transparent text-[14px] font-medium text-[var(--text-heading)] focus:outline-none"
              />
            </div>
          </div>

          {/* Name on Document */}
          <div className="space-y-2">
            <label className="block text-[13.5px] font-semibold text-[var(--text-heading)]">
              Name on Document
            </label>
            <div className="flex items-center bg-[var(--bg-card)] rounded-[18px] px-4 py-3.5 border border-[var(--border-color)] focus-within:border-[var(--primary)] transition-all shadow-xs">
              <User className="w-4 h-4 text-[var(--text-muted)] shrink-0 mr-3" />
              <input
                type="text"
                required
                value={nameOnDocument}
                onChange={(e) => setNameOnDocument(e.target.value)}
                placeholder="Full legal name as it appears on records"
                className="w-full bg-transparent text-[14px] text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
            </div>
          </div>

          {/* Details on Documents */}
          <div className="space-y-2">
            <label className="block text-[13.5px] font-semibold text-[var(--text-heading)]">
              Details on Documents
            </label>
            <textarea
              rows={4}
              value={documentDetails}
              onChange={(e) => setDocumentDetails(e.target.value)}
              placeholder="Provide registry details, file reference numbers, specific requirements or special instructions..."
              className="w-full bg-[var(--bg-card)] rounded-[18px] p-4 text-[14px] text-[var(--text-heading)] placeholder:text-[var(--text-muted)] border border-[var(--border-color)] focus:border-[var(--primary)] focus:outline-none transition-all shadow-xs resize-none"
            />
          </div>
        </div>

        {/* Sticky Bottom CTA */}
        <div className="sticky bottom-[68px] md:bottom-0 z-40 bg-[var(--bg-body)]/95 backdrop-blur-md pt-4 pb-4 mt-6 border-t border-[var(--border-color)] -mx-4 sm:-mx-6 px-4 sm:px-6">
          <button
            type="submit"
            disabled={!canContinue}
            className="w-full py-4 rounded-full bg-[#85e19e] hover:bg-[#74d38e] text-zinc-950 font-bold text-[15px] sm:text-[16px] transition-all shadow-md cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98]"
          >
            Continue to Review
          </button>
        </div>
      </form>

      {/* Select Document Type Bottom Drawer */}
      {typeDrawerOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center p-0 sm:p-4"
          onClick={() => setTypeDrawerOpen(false)}
        >
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" />
          <div
            className="relative w-full max-w-lg bg-[var(--bg-card)] rounded-t-[28px] sm:rounded-[28px] p-6 pb-8 shadow-2xl z-10 border border-[var(--border-color)] max-h-[82vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1 bg-[var(--border-color)] rounded-full mx-auto mb-4 shrink-0" />
            <h3 className="text-[17px] font-bold text-center text-[var(--text-heading)] mb-4 shrink-0">
              Select Document Type
            </h3>
            <div className="divide-y divide-[var(--border-color)]/60 overflow-y-auto flex-1">
              {DOCUMENT_TYPES.map((type) => {
                const selected = documentType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      setDocumentType(type);
                      setTypeDrawerOpen(false);
                    }}
                    className={`w-full py-3.5 px-2 flex items-center justify-between text-left text-[14.5px] cursor-pointer transition-colors ${
                      selected
                        ? "text-[var(--primary)] font-bold"
                        : "text-[var(--text-heading)] font-medium hover:text-[var(--primary)]"
                    }`}
                  >
                    <span>{type}</span>
                    {selected && <Check className="w-4 h-4 text-[var(--primary)]" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
