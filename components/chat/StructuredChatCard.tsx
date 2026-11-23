"use client";

import React from "react";
import Link from "next/link";
import { ListChecks, FileCheck2, ArrowRight, ShieldCheck } from "lucide-react";
import { resolveMediaUrl } from "@/lib/storage/mediaUrl";

export interface StructuredChatPayload {
  cardType: string;
  milestoneTitle?: string;
  title?: string;
  stageDetails?: string;
  summary?: string;
  status?: string;
  mediaUrls?: string[];
  targetLink?: string;
  timestamp?: string;
  taskId?: string;
}

export function parseStructuredChatMessage(
  rawText?: string | null
): StructuredChatPayload | null {
  if (!rawText || typeof rawText !== "string") return null;
  const trimmed = rawText.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return null;

  try {
    const parsed = JSON.parse(trimmed);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.cardType === "string"
    ) {
      return parsed as StructuredChatPayload;
    }
  } catch {
    return null;
  }
  return null;
}

export function formatChatPreview(rawText?: string | null): string {
  if (!rawText) return "No messages yet";
  const structured = parseStructuredChatMessage(rawText);
  if (structured) {
    const label =
      structured.cardType === "FINAL_SUBMISSION"
        ? "Final Report"
        : structured.cardType === "MILESTONE_UPDATE"
          ? "Milestone Update"
          : "Task Update";
    const title = structured.milestoneTitle || structured.title || label;
    return `${label}: ${title}`;
  }
  return rawText;
}

export function cleanStructuredDetails(
  rawDetails?: string | null,
  milestoneTitle?: string | null
): string {
  if (!rawDetails || typeof rawDetails !== "string") return "";
  let text = rawDetails.trim();
  // Strip legacy internal bracket prefixes like [FIELD_REPORT], [SUBMISSION], [UPDATE]
  text = text.replace(/^\[[A-Z0-9_\s-]+\]\s*/i, "").trim();
  // Strip duplicated "1. Milestone Title:" prefix if it repeats the card heading
  if (milestoneTitle) {
    const cleanTitle = milestoneTitle.replace(/^\d+\.\s*/, "").trim();
    if (cleanTitle) {
      const escaped = cleanTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const dupRegex = new RegExp(`^(?:\\d+\\.\\s*)?${escaped}\\s*[:\\-–—]\\s*`, "i");
      text = text.replace(dupRegex, "").trim();
    }
  }
  return text;
}

interface StructuredChatCardProps {
  payload: StructuredChatPayload;
  role: "USER" | "AGENT" | "ADMIN";
  taskId?: string;
  fallbackTime?: string;
}

export function StructuredChatCard({
  payload,
  role,
  taskId,
  fallbackTime,
}: StructuredChatCardProps) {
  const isFinal = payload.cardType === "FINAL_SUBMISSION";
  const isFieldReport = payload.cardType === "FIELD_REPORT";
  const categoryLabel = isFinal
    ? "Final Report"
    : payload.cardType === "PROPERTY_INTEL_UPDATE"
      ? "Property Intelligence"
      : isFieldReport
        ? "Field Update"
        : "Milestone Update";

  const title = (payload.milestoneTitle || payload.title || "Task Update")
    .replace(/^\d+\.\s*/, "")
    .trim();
  const details = cleanStructuredDetails(
    payload.stageDetails || payload.summary || "",
    title
  );
  const statusText = payload.status || (isFinal ? "Submitted" : "Completed");
  const isCompleted = /complet|approv|verif/i.test(statusText);

  const actionHref =
    role === "ADMIN"
      ? `/admin/reports${taskId ? `?taskId=${taskId}` : ""}`
      : role === "AGENT"
        ? `/agent/tasks/${taskId || payload.taskId || ""}`
        : payload.targetLink ||
          (taskId ? `/dashboard/tasks/${taskId}` : "/dashboard/tasks");

  const actionLabel =
    role === "ADMIN"
      ? "Inspect Full Report"
      : isFinal
        ? "View Report Details"
        : "View Milestone Details";

  const Icon = isFinal ? FileCheck2 : payload.cardType === "PROPERTY_INTEL_UPDATE" ? ShieldCheck : ListChecks;

  return (
    <div className="w-full min-w-[260px] max-w-[440px] rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)]/70 p-4 shadow-xs text-left space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--primary)] uppercase">
          <Icon className="w-3.5 h-3.5 shrink-0" />
          <span>{categoryLabel}</span>
        </div>
        {!isFieldReport &&
          statusText &&
          statusText.trim().toLowerCase() !== categoryLabel.trim().toLowerCase() &&
          statusText.trim().toLowerCase() !== "agent field report" && (
            <span
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                isCompleted
                  ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  : "bg-amber-500/12 text-amber-600 dark:text-amber-400"
              }`}
            >
              {statusText}
            </span>
          )}
      </div>

      <h4 className="text-[15px] font-bold text-[var(--text-heading)] leading-snug">
        {title}
      </h4>

      {details && (
        <p className="text-[13px] text-[var(--text-body)] leading-relaxed line-clamp-3">
          {details}
        </p>
      )}

      {Array.isArray(payload.mediaUrls) && payload.mediaUrls.length > 0 && (
        <div className="flex items-center gap-2 pt-0.5 overflow-x-auto">
          {payload.mediaUrls.slice(0, 4).map((url, idx) => {
            const thumbSrc = resolveMediaUrl(url, { width: 160 });
            const fullSrc = resolveMediaUrl(url);
            return (
              <a
                key={idx}
                href={fullSrc}
                target="_blank"
                rel="noreferrer"
                className="shrink-0"
              >
                <img
                  src={thumbSrc}
                  alt={`Evidence ${idx + 1}`}
                  loading="lazy"
                  decoding="async"
                  className="w-14 h-14 rounded-lg object-cover bg-[var(--bg-secondary)] hover:opacity-90 transition-opacity"
                />
              </a>
            );
          })}
          {payload.mediaUrls.length > 4 && (
            <span className="text-xs font-semibold text-[var(--text-muted)] px-1.5">
              +{payload.mediaUrls.length - 4}
            </span>
          )}
        </div>
      )}

      <div className="flex items-center justify-between pt-2.5 border-t border-[var(--border-color)]/60">
        <span className="text-[11.5px] text-[var(--text-muted)]">
          {payload.timestamp || fallbackTime || ""}
        </span>
        <Link
          href={actionHref}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline transition-colors"
        >
          <span>{actionLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}

