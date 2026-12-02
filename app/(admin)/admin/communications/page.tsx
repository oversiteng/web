"use client";

import { useState, useEffect } from "react";
import {
  Megaphone,
  Send,
  Users,
  Mail,
  Bell,
  Filter,
  Sparkles,
  Search,
  RefreshCw,
  CheckCircle2,
} from "lucide-react";
import { formatTimeAgo } from "@/lib/utils";

const QUICK_TEMPLATES = [
  {
    label: "KYC Completion Reminder (Operatives)",
    targetGroup: "AGENT",
    kycStatus: "PENDING",
    notificationType: "ALERT",
    title: "Action Required: Complete Your Oversite KYC Accreditation",
    message:
      "Please upload your remaining accreditation documents and NIN verification in the Field Operative portal to unlock live task dispatches in your coverage area.",
  },
  {
    label: "Urgent Tasks Available in Queue",
    targetGroup: "AGENT",
    kycStatus: "VERIFIED",
    notificationType: "TASK_UPDATE",
    title: "New High-Priority Field Tasks Available",
    message:
      "New Property Oversite and Due Diligence tasks have been posted to the live dispatch queue. Toggle your status Online to review and accept tasks.",
  },
  {
    label: "Platform Security & Policy Update (All Users)",
    targetGroup: "ALL",
    kycStatus: "ALL",
    notificationType: "SYSTEM",
    title: "Oversite Service & Security Update",
    message:
      "All field communications and deliverables are processed directly through Oversite Central Operations for your security and quality assurance.",
  },
  {
    label: "Waitlist Onboarding Invitation",
    targetGroup: "WAITLIST",
    kycStatus: "ALL",
    notificationType: "SYSTEM",
    title: "You're Invited: Early Access to Oversite.ng",
    message:
      "Your Oversite waitlist spot is now active! Complete your registration today to request verified ground inspections, errands, and due diligence across Nigeria.",
  },
];

export default function AdminCommunicationsPage() {
  const [activeTab, setActiveTab] = useState<"compose" | "history">("compose");

  // Audience Filter State
  const [targetGroup, setTargetGroup] = useState<
    "ALL" | "USER" | "AGENT" | "ADMIN" | "WAITLIST" | "CUSTOM"
  >("ALL");
  const [kycStatus, setKycStatus] = useState("ALL");
  const [agentTier, setAgentTier] = useState("ALL");
  const [availability, setAvailability] = useState("ALL");
  const [accountStatus, setAccountStatus] = useState("ALL");
  const [stateFilter, setStateFilter] = useState("");
  const [customUserIds, setCustomUserIds] = useState<string[]>([]);
  const [userSearchQuery, setUserSearchQuery] = useState("");

  // Composer State
  const [channel, setChannel] = useState<"BOTH" | "IN_APP" | "EMAIL">("BOTH");
  const [notificationType, setNotificationType] = useState<
    "SYSTEM" | "ALERT" | "TASK_UPDATE" | "PAYMENT"
  >("SYSTEM");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [actionLink, setActionLink] = useState("");

  // Preview & History Data
  const [matchedCount, setMatchedCount] = useState(0);
  const [sampleRecipients, setSampleRecipients] = useState<any[]>([]);
  const [directory, setDirectory] = useState<any[]>([]);
  const [recentEmails, setRecentEmails] = useState<any[]>([]);
  const [recentNotifications, setRecentNotifications] = useState<any[]>([]);
  const [isLoadingPreview, setIsLoadingPreview] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  async function fetchAudiencePreview() {
    setIsLoadingPreview(true);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const params = new URLSearchParams({
        targetGroup,
        kycStatus,
        agentTier,
        availability,
        accountStatus,
        stateFilter,
        customUserIds: customUserIds.join(","),
      });

      const res = await fetch(`/api/v1/admin/communications?${params.toString()}`, {
        credentials: "include",
        headers,
      });
      const json = await res.json();
      if (json.success && json.data) {
        setMatchedCount(json.data.matchedCount || 0);
        setSampleRecipients(json.data.sampleRecipients || []);
        setDirectory(json.data.directory || []);
        setRecentEmails(json.data.recentEmails || []);
        setRecentNotifications(json.data.recentNotifications || []);
      }
    } catch (err) {
      console.error("Failed to load audience preview:", err);
    } finally {
      setIsLoadingPreview(false);
    }
  }

  useEffect(() => {
    fetchAudiencePreview();
  }, [
    targetGroup,
    kycStatus,
    agentTier,
    availability,
    accountStatus,
    stateFilter,
    customUserIds,
  ]);

  const handleDisburse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      showToast("Please enter both a subject/title and message body.");
      return;
    }

    setIsSending(true);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/v1/admin/communications", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          targetGroup,
          kycStatus,
          agentTier,
          availability,
          accountStatus,
          stateFilter,
          customUserIds,
          channel,
          notificationType,
          title,
          message,
          actionLink: actionLink.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (json.success) {
        showToast(json.message || "Broadcast disbursed successfully!");
        setTitle("");
        setMessage("");
        setActionLink("");
        fetchAudiencePreview();
      } else {
        showToast(json.error?.message || "Failed to disburse broadcast");
      }
    } catch (err: any) {
      showToast(err.message || "Error disbursing broadcast");
    } finally {
      setIsSending(false);
    }
  };

  const toggleCustomUser = (id: string) => {
    setCustomUserIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const filteredDirectory = directory.filter((u) => {
    if (!userSearchQuery.trim()) return true;
    const q = userSearchQuery.toLowerCase();
    return (
      (u.name && u.name.toLowerCase().includes(q)) ||
      (u.email && u.email.toLowerCase().includes(q)) ||
      (u.operativeCode && u.operativeCode.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-5">
      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 flex items-center gap-2 bg-[var(--bg-card)] border border-[var(--primary)]/40 text-[var(--text-heading)] px-4 py-2.5 rounded-lg shadow-xl text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[var(--border-color)]">
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-widest text-[var(--primary)] flex items-center gap-1.5">
            <Megaphone className="w-3.5 h-3.5" />
            Communications &amp; Broadcasts
          </p>
          <h1 className="text-xl font-bold text-[var(--text-heading)] tracking-tight mt-0.5">
            Targeted Broadcast Center
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Disburse segmented AWS SES emails and real-time in-app notifications to clients, field operatives, or waitlist leads.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab("compose")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === "compose"
                  ? "bg-[var(--primary)] text-white"
                  : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
              }`}
            >
              Compose &amp; Target
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === "history"
                  ? "bg-[var(--primary)] text-white"
                  : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
              }`}
            >
              Audit Log ({recentEmails.length + recentNotifications.length})
            </button>
          </div>
          <button
            type="button"
            onClick={fetchAudiencePreview}
            className="p-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
            title="Refresh audience & logs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingPreview ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Matched Audience
          </p>
          <p className="text-xl font-bold text-[var(--primary)] mt-1 tabular-nums">
            {isLoadingPreview ? "—" : matchedCount}
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Active Segment
          </p>
          <p className="text-sm font-bold text-[var(--text-heading)] mt-1.5 truncate">
            {targetGroup}
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Recent Outbound Emails
          </p>
          <p className="text-xl font-bold text-[var(--text-heading)] mt-1 tabular-nums">
            {recentEmails.length}
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Recent In-App Alerts
          </p>
          <p className="text-xl font-bold text-[var(--text-heading)] mt-1 tabular-nums">
            {recentNotifications.length}
          </p>
        </div>
      </div>

      {activeTab === "compose" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left 8 Columns: Audience Builder + Message Composer */}
          <form onSubmit={handleDisburse} className="lg:col-span-8 space-y-5">
            {/* Step 1: Audience Segmentation */}
            <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-secondary)]/40">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-[var(--primary)]" />
                  1. Target Audience &amp; Filters
                </h2>
                <span className="px-2 py-0.5 rounded bg-[var(--primary)]/15 text-[var(--primary)] text-[11px] font-bold tabular-nums">
                  {matchedCount} Matched
                </span>
              </div>

              <div className="p-4 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { id: "ALL", label: "All Accounts" },
                    { id: "USER", label: "Clients (Users)" },
                    { id: "AGENT", label: "Field Operatives" },
                    { id: "ADMIN", label: "Platform Admins" },
                    { id: "WAITLIST", label: "Waitlist Leads" },
                    { id: "CUSTOM", label: "Hand-Picked" },
                  ].map((grp) => (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => setTargetGroup(grp.id as any)}
                      className={`px-3 py-2 rounded-md text-xs font-semibold border text-left transition-colors cursor-pointer ${
                        targetGroup === grp.id
                          ? "bg-[var(--primary)]/10 border-[var(--primary)] text-[var(--primary)]"
                          : "bg-[var(--bg-secondary)]/50 border-[var(--border-color)] text-[var(--text-heading)] hover:border-[var(--primary)]/40"
                      }`}
                    >
                      {grp.label}
                    </button>
                  ))}
                </div>

                {targetGroup !== "WAITLIST" && targetGroup !== "CUSTOM" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                    <div>
                      <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                        KYC Status
                      </label>
                      <select
                        value={kycStatus}
                        onChange={(e) => setKycStatus(e.target.value)}
                        className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md px-2.5 text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                      >
                        <option value="ALL">Any KYC Status</option>
                        <option value="VERIFIED">Verified Only</option>
                        <option value="SUBMITTED">Submitted (Pending Review)</option>
                        <option value="PENDING">Pending / Incomplete</option>
                        <option value="REJECTED">Rejected</option>
                      </select>
                    </div>

                    {(targetGroup === "ALL" || targetGroup === "AGENT") && (
                      <div>
                        <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Operative Tier
                        </label>
                        <select
                          value={agentTier}
                          onChange={(e) => setAgentTier(e.target.value)}
                          className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md px-2.5 text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                        >
                          <option value="ALL">All Operative Tiers</option>
                          <option value="GENERAL">General Operative</option>
                          <option value="TECHNICAL_SUPERVISOR">Technical Supervisor</option>
                          <option value="INVESTIGATOR">Investigator</option>
                          <option value="LEGAL_COUNSEL">Legal Counsel</option>
                          <option value="ENFORCEMENT_LIAISON">Enforcement Liaison</option>
                        </select>
                      </div>
                    )}

                    {(targetGroup === "ALL" || targetGroup === "AGENT") && (
                      <div>
                        <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Availability
                        </label>
                        <select
                          value={availability}
                          onChange={(e) => setAvailability(e.target.value)}
                          className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md px-2.5 text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                        >
                          <option value="ALL">Online &amp; Offline</option>
                          <option value="ONLINE">Online Only</option>
                          <option value="OFFLINE">Offline Only</option>
                        </select>
                      </div>
                    )}

                    <div>
                      <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                        Account Status
                      </label>
                      <select
                        value={accountStatus}
                        onChange={(e) => setAccountStatus(e.target.value)}
                        className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md px-2.5 text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                      >
                        <option value="ALL">Active &amp; Suspended</option>
                        <option value="ACTIVE">Active Accounts Only</option>
                        <option value="SUSPENDED">Suspended Accounts Only</option>
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                        State / City Filter
                      </label>
                      <input
                        type="text"
                        value={stateFilter}
                        onChange={(e) => setStateFilter(e.target.value)}
                        placeholder="e.g. Lagos, Abuja, Port Harcourt..."
                        className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md px-3 text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                      />
                    </div>
                  </div>
                )}

                {targetGroup === "CUSTOM" && (
                  <div className="space-y-2.5 pt-1">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-muted)]" />
                      <input
                        type="text"
                        value={userSearchQuery}
                        onChange={(e) => setUserSearchQuery(e.target.value)}
                        placeholder="Search directory by name, email, or OS-ID..."
                        className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md pl-8 pr-3 text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                      />
                    </div>

                    <div className="max-h-52 overflow-y-auto rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 divide-y divide-[var(--border-color)]">
                      {filteredDirectory.map((u) => {
                        const checked = customUserIds.includes(u.id);
                        return (
                          <label
                            key={u.id}
                            className="flex items-center justify-between px-3 py-2 text-xs cursor-pointer hover:bg-[var(--bg-card)]"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleCustomUser(u.id)}
                                className="accent-[var(--primary)]"
                              />
                              {u.operativeCode && (
                                <span className="font-mono text-[10px] font-bold text-[var(--primary)] shrink-0">
                                  {u.operativeCode}
                                </span>
                              )}
                              <span className="font-semibold text-[var(--text-heading)] truncate">
                                {u.name || u.email}
                              </span>
                              <span className="text-[10.5px] text-[var(--text-muted)] truncate">
                                ({u.email})
                              </span>
                            </div>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] shrink-0 ml-2">
                              {u.role}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Step 2: Message Composer */}
            <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-[var(--primary)]" />
                  2. Channel &amp; Message Content
                </h2>
              </div>

              <div className="p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                      Disbursement Channel
                    </label>
                    <select
                      value={channel}
                      onChange={(e) => setChannel(e.target.value as any)}
                      className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md px-2.5 text-xs font-medium text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                    >
                      <option value="BOTH">Both Email &amp; In-App Notification</option>
                      <option value="IN_APP">In-App Notification Only</option>
                      <option value="EMAIL">Email Dispatch Only (AWS SES)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                      Notification Category
                    </label>
                    <select
                      value={notificationType}
                      onChange={(e) => setNotificationType(e.target.value as any)}
                      className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md px-2.5 text-xs font-medium text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                    >
                      <option value="SYSTEM">SYSTEM (Platform Update)</option>
                      <option value="ALERT">ALERT (Urgent / Compliance)</option>
                      <option value="TASK_UPDATE">TASK_UPDATE (Operations)</option>
                      <option value="PAYMENT">PAYMENT (Wallet / Billing)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Email Subject / Notification Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Enter broadcast subject line or notification header..."
                    className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md px-3 text-xs font-medium text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Message Body
                  </label>
                  <textarea
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Write your official Oversite message to the selected recipients..."
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md p-3 text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Optional Action Deep Link
                  </label>
                  <input
                    type="text"
                    value={actionLink}
                    onChange={(e) => setActionLink(e.target.value)}
                    placeholder="e.g. /agent/verification or /dashboard/tasks"
                    className="w-full h-9 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md px-3 text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                  />
                </div>

                <div className="pt-1 flex justify-end">
                  <button
                    type="submit"
                    disabled={isSending || matchedCount === 0}
                    className="px-5 py-2.5 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {isSending
                        ? "Disbursing..."
                        : `Disburse to ${matchedCount} Matched Recipient${matchedCount === 1 ? "" : "s"}`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </form>

          {/* Right 4 Columns: Quick Templates + Live Audience Sample */}
          <div className="lg:col-span-4 space-y-5">
            <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--primary)]" />
                  Quick Templates
                </h3>
              </div>
              <div className="p-3 space-y-2">
                {QUICK_TEMPLATES.map((tpl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setTargetGroup(tpl.targetGroup as any);
                      setKycStatus(tpl.kycStatus);
                      setNotificationType(tpl.notificationType as any);
                      setTitle(tpl.title);
                      setMessage(tpl.message);
                    }}
                    className="w-full p-2.5 rounded-md bg-[var(--bg-secondary)]/60 hover:bg-[var(--primary)]/10 border border-[var(--border-color)] hover:border-[var(--primary)]/40 text-left transition-colors cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-[var(--text-heading)]">
                      {tpl.label}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                      {tpl.title}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40 flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[var(--primary)]" />
                  Audience Sample
                </h3>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                  {matchedCount} total
                </span>
              </div>

              <div className="p-3">
                {isLoadingPreview ? (
                  <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                    Calculating audience...
                  </p>
                ) : sampleRecipients.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                    No accounts match the current filter combination.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-color)] max-h-72 overflow-y-auto">
                    {sampleRecipients.map((r: any) => (
                      <div
                        key={r.id}
                        className="py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--text-heading)] truncate">
                            {r.operativeCode ? `${r.operativeCode} · ` : ""}
                            {r.name}
                          </p>
                          <p className="text-[10.5px] text-[var(--text-muted)] truncate">
                            {r.email}
                          </p>
                        </div>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-muted)] shrink-0">
                          {r.role}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* TAB 2: DISBURSEMENT AUDIT LOG */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-[var(--primary)]" />
                Outbound Emails ({recentEmails.length})
              </h3>
            </div>
            <div className="divide-y divide-[var(--border-color)] max-h-[540px] overflow-y-auto">
              {recentEmails.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] p-6 text-center">
                  No outbound emails logged yet.
                </p>
              ) : (
                recentEmails.map((em: any) => (
                  <div key={em.id} className="p-3.5 text-xs space-y-1 hover:bg-[var(--bg-secondary)]/30">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-heading)] truncate">
                        {em.subject}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 font-bold shrink-0">
                        {em.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      To: {em.toAddress} · {formatTimeAgo(em.createdAt)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-[var(--primary)]" />
                In-App Notifications ({recentNotifications.length})
              </h3>
            </div>
            <div className="divide-y divide-[var(--border-color)] max-h-[540px] overflow-y-auto">
              {recentNotifications.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] p-6 text-center">
                  No in-app notifications logged yet.
                </p>
              ) : (
                recentNotifications.map((nf: any) => (
                  <div key={nf.id} className="p-3.5 text-xs space-y-1 hover:bg-[var(--bg-secondary)]/30">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-heading)] truncate">
                        {nf.title}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--primary)]/15 text-[var(--primary)] font-bold shrink-0">
                        {nf.type}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-body)] line-clamp-2">
                      {nf.body}
                    </p>
                    <p className="text-[10.5px] text-[var(--text-muted)]">
                      Recipient: {nf.recipientName || nf.recipientEmail || "User"} ·{" "}
                      {formatTimeAgo(nf.createdAt)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
