"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, ChevronRight } from "lucide-react";
import { TaskTurnaroundInput } from "@/components/tasks/TaskTurnaroundInput";
import { CreditOrderSummaryCard } from "@/components/tasks/CreditOrderSummaryCard";

interface Milestone {
  id: string;
  name: string;
  date: string;
}

interface ProjectDraft {
  projectTitle?: string;
  projectName?: string;
  siteLocation?: string;
  describeProject?: string;
  keyOutcomes?: string;
  buildingType?: string;
  targetCompletion?: string;
  targetCompletionRaw?: string;
  reviewScope?: string;
  supervisorExpertise?: string;
  milestones?: Milestone[];
}

export default function ProjectOrderReviewPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [draft, setDraft] = useState<ProjectDraft | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [needsTopUp, setNeedsTopUp] = useState(false);
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);
  const [createdTaskId, setCreatedTaskId] = useState<string | null>(null);
  const [turnaround, setTurnaround] = useState<{ mode: "hours" | "date"; hours?: number; targetDate?: string }>({
    mode: "hours",
    hours: 72,
  });
  const [creditsRequired, setCreditsRequired] = useState(100);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem("oversite_project_draft");
      if (stored) {
        setDraft(JSON.parse(stored));
        return;
      }
    } catch (e) {
      console.error("Failed to parse project draft:", e);
    }

    // Fallback to URL search parameters
    const title = searchParams.get("title") || searchParams.get("name") || "Construction Project";
    const type = searchParams.get("type") || "Residential";
    const scope = searchParams.get("scope") || "Full Project Lifecycle";
    const expert = searchParams.get("expert") || "Structural Engineer";
    const date = searchParams.get("date") || "TBD";

    setDraft({
      projectTitle: title,
      projectName: title,
      buildingType: type,
      reviewScope: scope,
      supervisorExpertise: expert,
      targetCompletion: date,
      milestones: [],
    });
  }, [searchParams]);

  const projectTitle =
    draft?.projectTitle ||
    draft?.projectName ||
    searchParams.get("title") ||
    searchParams.get("name") ||
    "Construction Project";
  const siteLocation = draft?.siteLocation || "";
  const describeProject = draft?.describeProject || "";
  const keyOutcomes = draft?.keyOutcomes || "";
  const buildingType = draft?.buildingType || "Residential";
  const reviewScope = draft?.reviewScope || searchParams.get("scope") || "Full Project Lifecycle";
  const supervisorExpertise = draft?.supervisorExpertise || searchParams.get("expert") || "Structural Engineer";
  const targetCompletion = draft?.targetCompletion || "";
  const userMilestones = Array.isArray(draft?.milestones) ? draft.milestones : [];
  const milestonesCount = userMilestones.length;

  const handlePay = async () => {
    setIsSubmitting(true);
    setSubmitError(null);
    setNeedsTopUp(false);
    try {
      const token =
        typeof window !== "undefined"
          ? localStorage.getItem("oversite_token")
          : null;
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/v1/tasks", {
        method: "POST",
        headers,
        body: JSON.stringify({
          moduleType: "PROJECT_WATCH",
          title: `Project: ${projectTitle}`,
          locationAddress: siteLocation || undefined,
          description: [
            describeProject ? describeProject : null,
            keyOutcomes ? `Key Outcomes: ${keyOutcomes}` : null,
            `Building Type: ${buildingType}`,
            `Scope: ${reviewScope}`,
            `Supervisor Expertise: ${supervisorExpertise}`,
            targetCompletion ? `Target Completion: ${targetCompletion}` : null,
          ]
            .filter(Boolean)
            .join("\n"),
          requestedHours: turnaround.mode === "hours" ? turnaround.hours : undefined,
          requestedDeliveryDate: turnaround.mode === "date" && turnaround.targetDate ? turnaround.targetDate : undefined,
          milestones: userMilestones.map((m) => ({
            title: m.name,
            name: m.name,
            date: m.date,
          })),
          formData: {
            projectTitle,
            siteLocation,
            describeProject,
            keyOutcomes,
            buildingType,
            reviewScope,
            supervisorExpertise,
            targetCompletion,
            milestones: userMilestones,
            creditsRequired,
          },
        }),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        setCreatedTaskId(json.data?.id || null);
        sessionStorage.removeItem("oversite_project_draft");
        setIsSuccessModalOpen(true);
      } else {
        if (res.status === 402 || json?.error?.code === "INSUFFICIENT_CREDITS") {
          setNeedsTopUp(true);
        }
        setSubmitError(
          json?.error?.message || "Could not submit your project request. Please try again."
        );
      }
    } catch (err) {
      console.error("Booking payment error:", err);
      setSubmitError("Network error while submitting your request. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto min-h-[calc(100dvh-150px)] md:min-h-[calc(100vh-80px)] flex flex-col justify-between relative px-2 sm:px-4 animate-in fade-in duration-200">
      <div>
        {/* Top Header */}
        <div className="relative flex items-center justify-center py-4 mb-4">
          <button
            type="button"
            onClick={() => router.back()}
            className="absolute left-0 p-2 -ml-1 rounded-xl text-[var(--text-heading)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            aria-label="Back to form"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-[17px] sm:text-[19px] font-bold text-[var(--text-heading)] tracking-tight">
            Review your request
          </h1>
        </div>

        {/* Card 1: Project Details Card */}
        <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-color)] p-5 shadow-xs space-y-3.5">
          {/* Row 1: Service */}
          <div className="flex items-center justify-between text-[13.5px] sm:text-[14px]">
            <span className="text-[var(--text-muted)]">Service</span>
            <span className="font-semibold text-[var(--text-heading)] text-right">
              Project Monitoring
            </span>
          </div>

          <div className="border-b border-[var(--border-color)]/60" />

          {/* Row 2: Project Title */}
          <div className="flex items-center justify-between text-[13.5px] sm:text-[14px]">
            <span className="text-[var(--text-muted)]">Project title</span>
            <span className="font-semibold text-[var(--text-heading)] text-right truncate max-w-[220px]">
              {projectTitle}
            </span>
          </div>

          <div className="border-b border-[var(--border-color)]/60" />

          <div className="flex items-center justify-between text-[13.5px] sm:text-[14px]">
            <span className="text-[var(--text-muted)]">Scope</span>
            <span className="font-semibold text-[var(--text-heading)] text-right">
              {reviewScope}
            </span>
          </div>

          <div className="border-b border-[var(--border-color)]/60" />

          <div className="flex items-center justify-between text-[13.5px] sm:text-[14px]">
            <span className="text-[var(--text-muted)]">Preferred specialist</span>
            <span className="font-semibold text-[var(--text-heading)] text-right">
              {supervisorExpertise}
            </span>
          </div>

          <div className="border-b border-[var(--border-color)]/60" />

          <div className="flex items-center justify-between text-[13.5px] sm:text-[14px]">
            <span className="text-[var(--text-muted)]">Milestones</span>
            <span className="font-semibold text-[var(--text-heading)] text-right">
              {milestonesCount > 0 ? `${milestonesCount} stage(s) added` : "We'll set these up with you"}
            </span>
          </div>

          {userMilestones.length > 0 && (
            <div className="rounded-xl bg-[var(--bg-secondary)] p-3 space-y-1.5">
              {userMilestones.map((m, idx) => (
                <div key={m.id || idx} className="flex items-center justify-between text-[12.5px] gap-2">
                  <span className="font-medium text-[var(--text-heading)] truncate">
                    {idx + 1}. {m.name}
                  </span>
                  {m.date && (
                    <span className="text-[11.5px] text-[var(--text-muted)] shrink-0">
                      {m.date}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {siteLocation && (
            <>
              <div className="border-b border-[var(--border-color)]/60" />
              <div className="flex items-start justify-between text-[13.5px] sm:text-[14px] gap-3">
                <span className="text-[var(--text-muted)] shrink-0">Site address</span>
                <span className="font-semibold text-[var(--text-heading)] text-right max-w-[240px]">
                  {siteLocation}
                </span>
              </div>
            </>
          )}

          {describeProject && (
            <>
              <div className="border-b border-[var(--border-color)]/60" />
              <div className="flex items-start justify-between text-[13.5px] sm:text-[14px] gap-3">
                <span className="text-[var(--text-muted)] shrink-0">Description</span>
                <span className="font-medium text-[var(--text-heading)] text-right max-w-[240px]">
                  {describeProject}
                </span>
              </div>
            </>
          )}

          {keyOutcomes && (
            <>
              <div className="border-b border-[var(--border-color)]/60" />
              <div className="flex items-start justify-between text-[13.5px] sm:text-[14px] gap-3">
                <span className="text-[var(--text-muted)] shrink-0">Focus areas</span>
                <span className="font-semibold text-[var(--text-heading)] text-right line-clamp-2 max-w-[240px]">
                  {keyOutcomes}
                </span>
              </div>
            </>
          )}
        </div>

        {/* Card 2: Credit Cost Summary */}
        <CreditOrderSummaryCard
          moduleType="PROJECT_WATCH"
          fallbackCredits={100}
          onCreditsLoaded={({ creditsRequired: cr }) => setCreditsRequired(cr)}
        />

        {/* Card 3: Expected Delivery Turnaround */}
        <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-color)] p-5 mt-4 shadow-xs">
          <TaskTurnaroundInput
            defaultHours={72}
            valueHours={turnaround.hours}
            valueDate={turnaround.targetDate}
            onChange={setTurnaround}
          />
        </div>
      </div>

      {/* Bottom Sticky Action Button */}
      <div className="pt-6 pb-4 sticky bottom-[68px] md:bottom-0 bg-[var(--bg-body)]/95 backdrop-blur-md z-40 mt-6 border-t border-[var(--border-color)] -mx-2 sm:-mx-4 px-2 sm:px-4 space-y-3">
        {submitError && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-500 space-y-2">
            <p className="font-semibold">{submitError}</p>
            {needsTopUp && (
              <Link
                href="/billing/plans"
                className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[var(--primary)] text-white font-bold text-xs"
              >
                Top Up Credit Pack →
              </Link>
            )}
          </div>
        )}
        <button
          type="button"
          disabled={isSubmitting}
          onClick={handlePay}
          className="w-full py-4 rounded-full bg-[#85e19e] hover:bg-[#74d38e] text-zinc-950 font-semibold text-[16px] tracking-wide transition-all duration-200 shadow-md active:scale-[0.98] cursor-pointer disabled:opacity-50"
        >
          {isSubmitting ? "Reserving credits..." : `Confirm & Reserve ${creditsRequired} Credits`}
        </button>
      </div>

      {/* ── Success Confirmation Modal ── */}
      {isSuccessModalOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs transition-opacity animate-in fade-in"
            onClick={() => setIsSuccessModalOpen(false)}
          />
          <div className="relative w-full max-w-sm bg-[var(--bg-card)] border border-[var(--border-color)] rounded-3xl p-6 shadow-2xl text-center animate-in zoom-in-95 duration-200 z-10">
            <div className="w-14 h-14 rounded-full bg-[var(--primary-light)] text-[var(--primary)] flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <h2 className="text-[18px] font-bold text-[var(--text-heading)]">
              Project Monitoring Requested
            </h2>
            <p className="text-[12.5px] text-[var(--text-muted)] mt-2 leading-relaxed">
              We&apos;ve received your request for{" "}
              <span className="font-semibold text-[var(--text-heading)]">
                {projectTitle}
              </span>{" "}
              and are assigning a qualified supervisor to your site.
            </p>

            <div className="mt-6 space-y-2">
              <Link
                href="/dashboard/tasks"
                className="w-full py-3.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-bold text-[14px] flex items-center justify-center gap-1.5 transition-all shadow-md cursor-pointer active:scale-95"
              >
                <span>Track Your Project</span>
                <ChevronRight className="w-4 h-4" />
              </Link>
              <button
                type="button"
                onClick={() => router.push("/dashboard")}
                className="w-full py-2.5 rounded-full text-[13px] font-semibold text-[var(--text-heading)] bg-[var(--bg-secondary)] hover:bg-[var(--border-color)] border border-[var(--border-color)] transition-colors cursor-pointer"
              >
                Back to Dashboard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
