"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { resolveMediaUrl } from "@/lib/storage/mediaUrl";
import {
  FileCheck2,
  Check,
  X,
  Eye,
  ShieldCheck,
  Sparkles,
  Image as ImageIcon,
} from "lucide-react";
import { formatCurrency, formatTimeAgo } from "@/lib/utils";
import { DynamicLoadingState } from "@/components/ui/DynamicLoadingState";

interface AdminReportItem {
  id: string;
  taskId: string;
  agentId: string;
  operativeCode: string;
  agentName: string | null;
  agentEmail: string;
  taskTitle: string;
  moduleType: string;
  clientPriceNgn: number;
  agentPayoutNgn: number;
  platformMarginNgn: number;
  summary: string | null;
  findings: string | null;
  checklist?: any;
  measurements?: any;
  incidentalExpenses?: any;
  severity: string | null;
  completionPct: number;
  watermarkCode: string | null;
  officialNotes?: string | null;
  userRejectionReason?: string | null;
  status: string;
  media?: any[];
  createdAt: string;
}

export default function AdminQaReportsPage() {
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get("status")?.toUpperCase() || "SUBMITTED";
  const focusTaskId = searchParams.get("taskId");
  const focusReportId = searchParams.get("reportId");
  const [reports, setReports] = useState<AdminReportItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState(
    ["SUBMITTED", "UNDER_REVIEW", "APPROVED", "REJECTED", "ALL"].includes(initialStatus)
      ? initialStatus
      : "ALL"
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Inspector Drawer State
  const [inspectingReport, setInspectingReport] = useState<AdminReportItem | null>(
    null
  );
  const [officialNotesInput, setOfficialNotesInput] = useState(
    "Reviewed and verified by Oversite QA."
  );
  const [editSummary, setEditSummary] = useState("");
  const [editFindings, setEditFindings] = useState("");
  const [editMeasurements, setEditMeasurements] = useState<Record<string, string>>({});
  const [rejectionReasonInput, setRejectionReasonInput] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    if (inspectingReport) {
      setEditSummary(inspectingReport.summary || "");
      setEditFindings(inspectingReport.findings || "");
      const mObj =
        inspectingReport.measurements && typeof inspectingReport.measurements === "object"
          ? Object.fromEntries(
              Object.entries(inspectingReport.measurements).map(([k, v]) => [
                k,
                typeof v === "object" ? JSON.stringify(v) : String(v ?? ""),
              ])
            )
          : {};
      setEditMeasurements(mObj);
      setOfficialNotesInput(
        inspectingReport.officialNotes ||
          "Reviewed and verified by Oversite QA."
      );
    }
  }, [inspectingReport]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  async function loadReports(filter = statusFilter) {
    setIsLoading(true);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`/api/v1/admin/reports/pending?status=${filter}`, {
        credentials: "include",
        headers,
      });
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setReports(json.data);
        // Auto-open the targeted report if linked via ?reportId= or ?taskId= (#36)
        if (focusReportId || focusTaskId) {
          const match = json.data.find(
            (r: AdminReportItem) =>
              (focusReportId && r.id === focusReportId) ||
              (focusTaskId && r.taskId === focusTaskId)
          );
          if (match) {
            setInspectingReport(match);
          } else if (filter !== "ALL") {
            setStatusFilter("ALL");
          }
        }
      } else {
        setReports([]);
      }
    } catch (err) {
      console.error("Failed to load reports:", err);
      setReports([]);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadReports(statusFilter);
  }, [statusFilter]);

  const handleCompileDossier = async (report: AdminReportItem) => {
    setIsProcessing(true);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(
        `/api/v1/admin/tasks/${report.taskId}/reports/${report.id}/compile`,
        {
          method: "POST",
          credentials: "include",
          headers,
          body: JSON.stringify({
            officialNotes: officialNotesInput,
            summary: editSummary,
            findings: editFindings,
            measurements:
              Object.keys(editMeasurements).length > 0 ? editMeasurements : undefined,
          }),
        }
      );
      const json = await res.json();
      if (json.success) {
        showToast(
          `Report compiled (${json.data?.watermarkCode}) and sent to customer`
        );
        setInspectingReport(null);
        loadReports(statusFilter);
      } else {
        showToast(json.error?.message || "Failed to compile report");
      }
    } catch (err: any) {
      showToast(err.message || "Error compiling report");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApproveAndCredit = async (report: AdminReportItem) => {
    setIsProcessing(true);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(
        `/api/v1/tasks/${report.taskId}/reports/${report.id}/approve`,
        {
          method: "POST",
          credentials: "include",
          headers,
        }
      );

      const json = await res.json();
      if (json.success) {
        setInspectingReport(null);
        loadReports(statusFilter);
        showToast(
          `Approved. Agent ${report.operativeCode} credited ${formatCurrency(report.agentPayoutNgn)}`
        );
      } else {
        showToast(json.error?.message || "Failed to approve report");
      }
    } catch (err: any) {
      showToast(err.message || "Failed to approve report");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReject = async (report: AdminReportItem) => {
    setIsProcessing(true);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(
        `/api/v1/tasks/${report.taskId}/reports/${report.id}/reject`,
        {
          method: "POST",
          credentials: "include",
          headers,
          body: JSON.stringify({
            reason:
              rejectionReasonInput.trim() ||
              "Please provide clearer photos or additional verification details.",
          }),
        }
      );

      const json = await res.json();
      if (json.success) {
        setInspectingReport(null);
        loadReports(statusFilter);
        showToast(`Report returned for revision to ${report.operativeCode}`);
      } else {
        showToast(json.error?.message || "Failed to reject report");
      }
    } catch (err: any) {
      showToast(err.message || "Failed to reject report");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      {toastMessage && (
        <div className="fixed top-4 left-4 right-4 z-50 flex justify-center pointer-events-none">
          <div className="bg-[var(--bg-card)] border border-[var(--primary-border)] text-[var(--text-heading)] px-4 py-2.5 rounded-2xl shadow-xl text-xs font-semibold">
            {toastMessage}
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-heading)] tracking-tight flex items-center gap-2">
            <FileCheck2 className="w-6 h-6 text-[var(--primary)]" />
            Reports &amp; QA
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Review agent reports, send verified PDFs to customers, and approve agent payouts.
          </p>
        </div>

        <div className="flex items-center gap-1 flex-wrap border-b border-[var(--border-color)] w-full pb-2">
          {[
            { id: "SUBMITTED", label: "Pending QA" },
            { id: "UNDER_REVIEW", label: "Sent to Customer" },
            { id: "APPROVED", label: "Approved & Paid" },
            { id: "REJECTED", label: "Returned" },
            { id: "ALL", label: "All Reports" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                statusFilter === tab.id
                  ? "bg-[var(--primary)] text-white"
                  : "bg-[var(--bg-card)] text-[var(--text-muted)] border border-[var(--border-color)] hover:text-[var(--text-heading)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <DynamicLoadingState variant="documents" count={3} />
      ) : reports.length === 0 ? (
        <div className="p-8 text-center text-xs text-[var(--text-muted)] rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)]">
          No reports in this queue.
        </div>
      ) : (
        <div className="space-y-3.5">
          {reports.map((rpt) => (
            <div
              key={rpt.id}
              className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] flex flex-col lg:flex-row justify-between lg:items-center gap-4 shadow-xs"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-muted)]">
                    {rpt.moduleType}
                  </span>
                  <span className="text-sm font-bold text-[var(--text-heading)]">
                    {rpt.taskTitle}
                  </span>
                  {rpt.watermarkCode && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--primary-light)] text-[var(--primary)] font-bold">
                      {rpt.watermarkCode}
                    </span>
                  )}
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    {rpt.status}
                  </span>
                </div>

                <p className="text-xs text-[var(--text-muted)]">
                  Agent:{" "}
                  <span className="font-mono font-bold text-[var(--primary)]">
                    {rpt.operativeCode}
                  </span>{" "}
                  ({rpt.agentName || rpt.agentEmail}) · Payout:{" "}
                  <strong className="text-[var(--text-heading)]">
                    {formatCurrency(rpt.agentPayoutNgn)}
                  </strong>{" "}
                  · Submitted {formatTimeAgo(rpt.createdAt)}
                </p>

                {rpt.summary && (
                  <p className="text-xs text-[var(--text-body)] max-w-2xl line-clamp-2">
                    {rpt.summary}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 self-end lg:self-center shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setInspectingReport(rpt);
                    setOfficialNotesInput(
                      rpt.officialNotes ||
                        "Reviewed and verified by Oversite QA."
                    );
                    setRejectionReasonInput("");
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[var(--bg-secondary)] hover:bg-[var(--primary-light)] text-xs font-semibold text-[var(--text-heading)] border border-[var(--border-color)] flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-[var(--primary)]" />
                  <span>Review Report</span>
                </button>

                {rpt.status !== "APPROVED" && (
                  <button
                    type="button"
                    onClick={() => handleApproveAndCredit(rpt)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Approve &amp; Pay {formatCurrency(rpt.agentPayoutNgn)}</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Slide-Over Report Inspector & Dossier Compiler Drawer */}
      {inspectingReport && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-2xl bg-[var(--bg-card)] border-l border-[var(--border-color)] h-full overflow-y-auto p-6 space-y-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[var(--border-color)]">
              <div>
                <h2 className="text-lg font-bold text-[var(--text-heading)] flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[var(--primary)]" />
                  <span>Review Report</span>
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  {inspectingReport.taskTitle} · Agent{" "}
                  <strong className="font-mono text-[var(--primary)]">
                    {inspectingReport.operativeCode}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingReport(null)}
                className="p-2 rounded-xl bg-[var(--bg-secondary)] text-[var(--text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 p-4 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs">
              <div>
                <span className="text-[var(--text-muted)] block">Report Status</span>
                <strong className="text-sm text-[var(--text-heading)]">
                  {inspectingReport.status === "APPROVED"
                    ? "Approved & Paid ✓"
                    : inspectingReport.status.replace(/_/g, " ")}
                </strong>
              </div>
              <div>
                <span className="text-[var(--primary)] font-semibold block">
                  Agent Payout
                </span>
                <strong className="text-sm text-[var(--primary)]">
                  {formatCurrency(inspectingReport.agentPayoutNgn)}
                </strong>
              </div>
              <div>
                <span className="text-[var(--text-muted)] block">Risk / Severity</span>
                <strong className="text-sm text-[var(--text-heading)]">
                  {inspectingReport.severity || "NORMAL"}
                </strong>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] space-y-1.5">
                <label className="font-bold text-[var(--text-heading)] uppercase tracking-wider text-[10px] block">
                  Summary
                </label>
                <textarea
                  rows={2}
                  value={editSummary}
                  onChange={(e) => setEditSummary(e.target.value)}
                  className="w-full rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] p-2.5 text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                />
              </div>

              <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] space-y-1.5">
                <label className="font-bold text-[var(--text-heading)] uppercase tracking-wider text-[10px] block">
                  Findings
                </label>
                <textarea
                  rows={3}
                  value={editFindings}
                  onChange={(e) => setEditFindings(e.target.value)}
                  className="w-full rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] p-2.5 text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                />
              </div>

              {Object.keys(editMeasurements).length > 0 && (
                <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] space-y-2">
                  <span className="font-bold text-[var(--text-heading)] uppercase tracking-wider text-[10px] block">
                    Submitted Details
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {Object.entries(editMeasurements).map(([k, v]) => (
                      <div
                        key={k}
                        className="px-3 py-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] flex flex-col gap-1"
                      >
                        <label className="text-[10px] font-semibold text-[var(--text-muted)] uppercase">
                          {k.replace(/([A-Z])/g, " $1").replace(/_/g, " ").trim()}
                        </label>
                        <input
                          type="text"
                          value={v}
                          onChange={(e) =>
                            setEditMeasurements((prev) => ({
                              ...prev,
                              [k]: e.target.value,
                            }))
                          }
                          className="w-full h-7 px-2 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-semibold text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {Array.isArray(inspectingReport.checklist) &&
                inspectingReport.checklist.length > 0 && (
                  <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] space-y-2">
                    <span className="font-bold text-[var(--text-heading)] uppercase tracking-wider text-[10px] block">
                      Deliverables Checklist ({inspectingReport.checklist.length})
                    </span>
                    <div className="space-y-1.5">
                      {inspectingReport.checklist.map((item: any, idx: number) => {
                        const label =
                          typeof item === "string"
                            ? item
                            : item?.label || item?.title || JSON.stringify(item);
                        const checked =
                          typeof item === "object" ? Boolean(item?.checked ?? item?.status === "COMPLETED") : true;
                        return (
                          <div key={idx} className="flex items-center gap-2 text-xs text-[var(--text-heading)]">
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold ${
                                checked
                                  ? "bg-emerald-500/20 text-emerald-500"
                                  : "bg-amber-500/20 text-amber-500"
                              }`}
                            >
                              {checked ? "✓" : "•"}
                            </span>
                            <span>{label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

              <div className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                <div>
                  <span className="text-xs font-bold text-[var(--text-heading)] block">
                    Report PDF
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Ref: {inspectingReport.watermarkCode || "Not generated yet"}
                  </span>
                </div>
                <a
                  href={`/api/v1/reports/${inspectingReport.id}/pdf`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-semibold hover:opacity-90"
                >
                  Preview PDF
                </a>
              </div>

              {Array.isArray(inspectingReport.media) &&
                inspectingReport.media.length > 0 && (
                  <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] space-y-2.5">
                    <span className="font-bold text-[var(--text-heading)] uppercase tracking-wider text-[10px] block">
                      Attached Photos &amp; Media ({inspectingReport.media.length})
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {inspectingReport.media.map((m: any, idx: number) => {
                        const thumbUrl = resolveMediaUrl(m.mediaUrl || m.url, { width: 420 });
                        const fullUrl = resolveMediaUrl(m.mediaUrl || m.url);
                        return (
                          <a
                            key={m.id || idx}
                            href={fullUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="group block rounded-lg overflow-hidden bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--primary)] transition-colors"
                          >
                            <div className="aspect-video bg-[var(--bg-secondary)] overflow-hidden">
                              <img
                                src={thumbUrl}
                                alt={m.caption || `Evidence #${idx + 1}`}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            </div>
                            <div className="px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-heading)]">
                              <ImageIcon className="w-3 h-3 text-[var(--primary)] shrink-0" />
                              <span className="truncate">{m.caption || `Evidence #${idx + 1}`}</span>
                            </div>
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}
            </div>

            {/* Report PDF Generation Form */}
            <div className="p-4 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--primary-border)] space-y-3">
              <label className="block text-xs font-bold text-[var(--primary)]">
                QA Notes (Included on Customer PDF)
              </label>
              <textarea
                rows={2}
                value={officialNotesInput}
                onChange={(e) => setOfficialNotesInput(e.target.value)}
                className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-2.5 text-xs text-[var(--text-heading)]"
              />
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => handleCompileDossier(inspectingReport)}
                className="w-full py-2.5 rounded-xl bg-[var(--primary)] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  Generate PDF &amp; Send to Customer
                </span>
              </button>
            </div>

            {/* Return for Revision or Direct Approve & Pay */}
            <div className="p-4 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-color)] space-y-3">
              <input
                type="text"
                value={rejectionReasonInput}
                onChange={(e) => setRejectionReasonInput(e.target.value)}
                placeholder="Notes if returning to agent for changes..."
                className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs text-[var(--text-heading)]"
              />
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => handleReject(inspectingReport)}
                  className="px-4 py-2 rounded-xl bg-red-500/15 text-red-600 dark:text-red-400 text-xs font-bold cursor-pointer"
                >
                  Request Changes
                </button>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => handleApproveAndCredit(inspectingReport)}
                  className="px-4 py-2 rounded-xl bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    Approve &amp; Pay Agent ({formatCurrency(inspectingReport.agentPayoutNgn)})
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
