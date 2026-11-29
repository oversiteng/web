"use client";

import React, { useState } from "react";
import { Clock, Calendar } from "lucide-react";

interface TaskTurnaroundInputProps {
  defaultHours?: number;
  valueHours?: number;
  valueDate?: string;
  onChange: (payload: {
    mode: "hours" | "date";
    hours?: number;
    targetDate?: string;
  }) => void;
}

/**
 * Reusable End-User Turnaround Selector:
 * Pre-fills Oversite's default turnaround hours while letting the user choose
 * either custom hours OR a specific target delivery date.
 */
export function TaskTurnaroundInput({
  defaultHours = 48,
  valueHours,
  valueDate,
  onChange,
}: TaskTurnaroundInputProps) {
  const [mode, setMode] = useState<"hours" | "date">(valueDate ? "date" : "hours");
  const [hours, setHours] = useState<string>(String(valueHours ?? defaultHours));
  const [targetDate, setTargetDate] = useState<string>(valueDate || "");

  const minDateIso = new Date(Date.now() + 12 * 3600 * 1000)
    .toISOString()
    .slice(0, 16);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-[var(--text-heading)]">
          Expected Delivery Turnaround
        </label>
        <div className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] p-0.5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode("hours");
              const num = Math.max(6, Number(hours) || defaultHours);
              onChange({ mode: "hours", hours: num });
            }}
            className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors ${
              mode === "hours"
                ? "bg-[var(--primary)] text-white"
                : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>Hours</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("date");
              onChange({ mode: "date", targetDate });
            }}
            className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors ${
              mode === "date"
                ? "bg-[var(--primary)] text-white"
                : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
            }`}
          >
            <Calendar className="w-3 h-3" />
            <span>Target Date</span>
          </button>
        </div>
      </div>

      {mode === "hours" ? (
        <div className="relative">
          <input
            type="number"
            min={6}
            max={720}
            value={hours}
            placeholder={`${defaultHours} (default)`}
            onChange={(e) => {
              setHours(e.target.value);
              const parsed = Number(e.target.value);
              if (Number.isFinite(parsed) && parsed >= 6) {
                onChange({ mode: "hours", hours: parsed });
              }
            }}
            className="w-full h-11 px-3.5 pr-16 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] text-sm text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
          />
          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-[var(--text-muted)]">
            hours
          </span>
        </div>
      ) : (
        <input
          type="datetime-local"
          min={minDateIso}
          value={targetDate}
          onChange={(e) => {
            setTargetDate(e.target.value);
            onChange({ mode: "date", targetDate: e.target.value });
          }}
          className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] text-sm text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
        />
      )}

      <p className="text-[11px] text-[var(--text-muted)]">
        Default standard turnaround is <strong>{defaultHours} hours</strong>. You can keep the default or specify your preferred hours or target date.
      </p>
    </div>
  );
}
