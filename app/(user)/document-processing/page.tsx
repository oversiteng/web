"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, FileText, Calendar, ChevronRight, Inbox } from "lucide-react";
import { DynamicLoadingState } from "@/components/ui/DynamicLoadingState";

type DocFilter = "ALL" | "NEEDS_INFO" | "CASE_PACK_READY" | "FILED";

interface DocTaskItem {
  id: string;
  title: string;
  status: string;
  createdAt: string;
  clientPromisedDeliveryDate?: string | null;
  formData?: Record<string, any> | null;
}

const FILTER_TABS: { id: DocFilter; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "NEEDS_INFO", label: "Needs Info" },
  { id: "CASE_PACK_READY", label: "Case Pack Ready" },
  { id: "FILED", label: "Filed" },
];

function mapDocBucket(status: string): Exclude<DocFilter, "ALL"> {
  const s = String(status || "").toUpperCase();
  if (s === "DRAFT" || s === "UNDER_REVIEW") return "NEEDS_INFO";
  if (s === "COMPLETED" || s === "REPORT_SUBMITTED") return "FILED";
  return "CASE_PACK_READY";
}

function getBucketBadge(bucket: Exclude<DocFilter, "ALL">) {
  switch (bucket) {
    case "NEEDS_INFO":
      return {
        label: "Needs Info",
        dot: "bg-amber-500",
        pill: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
      };
    case "FILED":
      return {
        label: "Filed",
        dot: "bg-emerald-500",
        pill: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
      };
    case "CASE_PACK_READY":
    default:
      return {
        label: "Case Pack Ready",
        dot: "bg-blue-500",
        pill: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
      };
  }
}

export default function DocumentProcessingPage() {
  const router = useRouter();
  const [tasks, setTasks] = useState<DocTaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<DocFilter>("ALL");

  useEffect(() => {
    async function loadDocRequests() {
      try {
        const token =
          typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const res = await fetch("/api/v1/tasks?module=DOCUMENT_PROCESSING", {
          credentials: "include",
          headers,
        });
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setTasks(json.data);
        } else {
          setTasks([]);
        }
      } catch (err) {
        console.error("Failed to load document processing requests:", err);
        setTasks([]);
      } finally {
        setLoading(false);
      }
    }
    loadDocRequests();
  }, []);

  const filteredTasks = useMemo(() => {
    if (activeFilter === "ALL") return tasks;
    return tasks.filter((t) => mapDocBucket(t.status) === activeFilter);
  }, [tasks, activeFilter]);

  return (
    <div className="bg-[var(--bg-body)] min-h-[calc(100dvh-150px)] md:min-h-[calc(100vh-80px)] text-[var(--text-heading)]">
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-4 space-y-5">
        {/* Header */}
        <div className="relative flex items-center justify-center py-2">
          <button
            type="button"
            onClick={() => router.push("/dashboard")}
            aria-label="Back to dashboard"
            className="absolute left-0 p-2 -ml-2 text-[var(--text-heading)] hover:opacity-75 transition-opacity cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <h1 className="text-[17px] sm:text-[18px] font-bold tracking-tight">
            Document Processing
          </h1>

          <Link
            href="/document-processing/new"
            aria-label="New document processing request"
            className="absolute right-0 w-10 h-10 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--primary)] flex items-center justify-center text-[var(--text-heading)] transition-colors shadow-xs"
          >
            <Plus className="w-5 h-5" />
          </Link>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {FILTER_TABS.map((tab) => {
            const isActive = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className={`px-4 py-2 rounded-full text-[13px] font-semibold whitespace-nowrap transition-all cursor-pointer border ${
                  isActive
                    ? "bg-[var(--primary)] text-white border-[var(--primary)] shadow-xs"
                    : "bg-[var(--bg-card)] text-[var(--text-heading)] border-[var(--border-color)] hover:border-[var(--primary)]/50"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* List / Empty State */}
        {loading ? (
          <DynamicLoadingState variant="documents" count={3} />
        ) : filteredTasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-24 px-6 space-y-3">
            <div className="w-16 h-16 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-muted)]">
              <Inbox className="w-8 h-8 stroke-[1.5]" />
            </div>
            <h2 className="text-[16px] font-bold text-[var(--text-heading)]">
              No requests in this category
            </h2>
            <p className="text-[13px] text-[var(--text-muted)] max-w-xs leading-relaxed">
              Tap the plus button above to submit a new document processing request.
            </p>
            <Link
              href="/document-processing/new"
              className="mt-2 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>New Document Request</span>
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredTasks.map((item) => {
              const bucket = mapDocBucket(item.status);
              const badge = getBucketBadge(bucket);
              const docType = item.formData?.documentType || item.title;
              const nameOnDoc = item.formData?.nameOnDocument || "";
              const refCode = `DOC-${String(item.id).replace(/[^a-zA-Z0-9]/g, "").slice(0, 5).toUpperCase()}`;
              const deliveryRaw =
                item.formData?.fulfillmentDate || item.clientPromisedDeliveryDate || item.createdAt;
              const deliveryLabel = (() => {
                if (!deliveryRaw) return "TBD";
                const d = new Date(deliveryRaw);
                return Number.isNaN(d.getTime())
                  ? String(deliveryRaw)
                  : d.toLocaleDateString("en-GB");
              })();

              return (
                <Link
                  key={item.id}
                  href={`/dashboard/tasks/${item.id}`}
                  className="block rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--primary)]/50 p-4 sm:p-5 transition-all shadow-xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-full bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-[14.5px] font-bold text-[var(--text-heading)] truncate">
                          {docType}
                        </h3>
                        <p className="text-[12.5px] text-[var(--text-muted)] truncate mt-0.5">
                          {refCode}
                          {nameOnDoc ? ` • ${nameOnDoc}` : ""}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${badge.pill}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                      {badge.label}
                    </span>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[var(--border-color)]/60 flex items-center justify-between text-[12.5px]">
                    <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Delivery: {deliveryLabel}</span>
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[var(--primary)] font-semibold">
                      <span>View details</span>
                      <ChevronRight className="w-4 h-4" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
