"use client";

import React, { useEffect, useState, useCallback } from "react";
import { apiClient } from "@/lib/api/client";
import { useAuth } from "@/context/AuthContext";
import {
  Headphones,
  MessageSquare,
  Send,
  CheckCircle2,
  HelpCircle,
  Plus,
  Trash2,
  RefreshCw,
  User as UserIcon,
  ShieldAlert,
  Search,
} from "lucide-react";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

interface SupportMessageItem {
  id: string;
  sender: "user" | "agent";
  senderName: string;
  senderRole: string;
  text: string;
  createdAt: string;
}

interface SupportTicketRecord {
  userId: string;
  userName: string;
  userEmail: string;
  userPhone: string | null;
  userRole: string;
  status: "OPEN" | "PENDING_USER" | "RESOLVED";
  priority: "NORMAL" | "HIGH" | "URGENT";
  category: string;
  updatedAt: string;
  messages: SupportMessageItem[];
}

interface SupportFaqItem {
  id: string;
  q: string;
  a: string;
  category?: string;
}

export default function AdminSupportHelpdeskPage() {
  const { user } = useAuth();
  const canWrite =
    user?.role === "SUPER_ADMIN" || user?.adminPolicy?.canWrite !== false;
  const canDelete =
    user?.role === "SUPER_ADMIN" || Boolean(user?.adminPolicy?.canDelete);

  const [activeTab, setActiveTab] = useState<"LIVE_CHAT" | "FAQS">("LIVE_CHAT");
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [faqs, setFaqs] = useState<SupportFaqItem[]>([]);
  const [summary, setSummary] = useState({
    totalTickets: 0,
    openTickets: 0,
    pendingUser: 0,
    resolvedTickets: 0,
  });
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // FAQ form & confirm modal state
  const [newFaqQ, setNewFaqQ] = useState("");
  const [newFaqA, setNewFaqA] = useState("");
  const [savingFaqs, setSavingFaqs] = useState(false);
  const [faqToDelete, setFaqToDelete] = useState<SupportFaqItem | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const loadHelpdesk = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await apiClient.get("/api/v1/support/tickets?mode=admin");
      const data = res?.data || res;
      if (Array.isArray(data?.tickets)) {
        setTickets(data.tickets);
        setSelectedUserId((prev) =>
          prev || (data.tickets.length > 0 ? data.tickets[0].userId : null)
        );
      }
      if (Array.isArray(data?.faqs)) setFaqs(data.faqs);
      if (data?.summary) setSummary(data.summary);
    } catch {
      // Ignore transient poll errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHelpdesk();
    const interval = setInterval(loadHelpdesk, 10000);
    return () => clearInterval(interval);
  }, [loadHelpdesk]);

  const selectedTicket =
    tickets.find((t) => t.userId === selectedUserId) || null;

  const filteredTickets = tickets.filter((t) => {
    if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        t.userName.toLowerCase().includes(q) ||
        t.userEmail.toLowerCase().includes(q) ||
        t.userRole.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim() || !canWrite || sending) return;

    setSending(true);
    try {
      await apiClient.post("/api/v1/support/tickets", {
        targetUserId: selectedTicket.userId,
        text: replyText.trim(),
        status: "PENDING_USER",
      });
      setReplyText("");
      await loadHelpdesk();
    } catch {
      showToast("Failed to send support reply.");
    } finally {
      setSending(false);
    }
  };

  const handleStatusChange = async (
    targetUserId: string,
    status: "OPEN" | "PENDING_USER" | "RESOLVED"
  ) => {
    if (!canWrite) return;
    try {
      await apiClient.patch("/api/v1/support/tickets", {
        targetUserId,
        status,
      });
      showToast(`Ticket marked as ${status.replace("_", " ")}`);
      await loadHelpdesk();
    } catch {
      showToast("Failed to update ticket status.");
    }
  };

  const handleAddFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFaqQ.trim() || !newFaqA.trim() || !canWrite) return;
    const updated: SupportFaqItem[] = [
      ...faqs,
      {
        id: `faq-${Date.now()}`,
        q: newFaqQ.trim(),
        a: newFaqA.trim(),
      },
    ];
    setSavingFaqs(true);
    try {
      await apiClient.patch("/api/v1/support/tickets", { faqs: updated });
      setFaqs(updated);
      setNewFaqQ("");
      setNewFaqA("");
      showToast("FAQ published to /support");
    } catch {
      showToast("Failed to publish FAQ");
    } finally {
      setSavingFaqs(false);
    }
  };

  const handleConfirmDeleteFaq = async () => {
    if (!canDelete || !faqToDelete) return;
    const updated = faqs.filter((f) => f.id !== faqToDelete.id);
    setSavingFaqs(true);
    try {
      await apiClient.patch("/api/v1/support/tickets", { faqs: updated });
      setFaqs(updated);
      showToast("FAQ removed");
    } catch {
      showToast("Failed to delete FAQ");
    } finally {
      setSavingFaqs(false);
      setFaqToDelete(null);
    }
  };

  return (
    <div className="space-y-5">
      {toast && (
        <div className="fixed top-4 right-4 z-50 flex items-center gap-2 bg-[var(--bg-card)] border border-[var(--primary)]/40 text-[var(--text-heading)] px-4 py-2.5 rounded-lg shadow-xl text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[var(--border-color)]">
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-widest text-[var(--primary)] flex items-center gap-1.5">
            <Headphones className="w-3.5 h-3.5" />
            CRS / Live Support Helpdesk
          </p>
          <h1 className="text-xl font-bold text-[var(--text-heading)] tracking-tight mt-0.5">
            Customer &amp; Operative Support Center
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Manage live support threads from clients &amp; operatives and publish official helpdesk FAQs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab("LIVE_CHAT")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === "LIVE_CHAT"
                  ? "bg-[var(--primary)] text-white"
                  : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
              }`}
            >
              Support Queue ({summary.openTickets} Open)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("FAQS")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === "FAQS"
                  ? "bg-[var(--primary)] text-white"
                  : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
              }`}
            >
              Manage FAQs ({faqs.length})
            </button>
          </div>
          <button
            type="button"
            onClick={loadHelpdesk}
            className="p-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Total Inquiries
          </p>
          <p className="text-xl font-bold text-[var(--text-heading)] mt-1 tabular-nums">
            {summary.totalTickets}
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-amber-500/30">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-amber-500">
            Open (Needs Reply)
          </p>
          <p className="text-xl font-bold text-amber-500 mt-1 tabular-nums">
            {summary.openTickets}
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Awaiting User
          </p>
          <p className="text-xl font-bold text-blue-500 mt-1 tabular-nums">
            {summary.pendingUser}
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Resolved
          </p>
          <p className="text-xl font-bold text-emerald-500 mt-1 tabular-nums">
            {summary.resolvedTickets}
          </p>
        </div>
      </div>

      {activeTab === "LIVE_CHAT" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[540px]">
          {/* Left Column: Ticket Queue */}
          <div className="lg:col-span-5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] flex flex-col overflow-hidden">
            <div className="p-3 border-b border-[var(--border-color)] space-y-2.5 bg-[var(--bg-secondary)]/30">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)]">
                  Queue ({filteredTickets.length})
                </span>
                <div className="flex gap-1">
                  {["ALL", "OPEN", "PENDING_USER", "RESOLVED"].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                        statusFilter === st
                          ? "bg-[var(--primary)] text-white"
                          : "bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                      }`}
                    >
                      {st === "PENDING_USER" ? "REPLIED" : st}
                    </button>
                  ))}
                </div>
              </div>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by name, email, or role..."
                  className="w-full h-8 pl-8 pr-3 rounded-md bg-[var(--bg-card)] border border-[var(--border-color)] text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-color)]">
              {filteredTickets.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                  No support tickets match this filter. Incoming user &amp; operative support chats appear here immediately.
                </div>
              ) : (
                filteredTickets.map((ticket) => {
                  const lastMsg = ticket.messages[ticket.messages.length - 1] || null;
                  const isSelected = ticket.userId === selectedUserId;
                  return (
                    <button
                      key={ticket.userId}
                      type="button"
                      onClick={() => setSelectedUserId(ticket.userId)}
                      className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-[var(--primary)]/10 border-l-2 border-l-[var(--primary)]"
                          : "hover:bg-[var(--bg-secondary)]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-semibold text-xs text-[var(--text-heading)] truncate">
                            {ticket.userName}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[9.5px] font-mono font-bold uppercase shrink-0">
                            {ticket.userRole}
                          </span>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase shrink-0 ${
                            ticket.status === "OPEN"
                              ? "bg-amber-500/15 text-amber-500"
                              : ticket.status === "RESOLVED"
                              ? "bg-emerald-500/15 text-emerald-500"
                              : "bg-blue-500/15 text-blue-500"
                          }`}
                        >
                          {ticket.status === "PENDING_USER" ? "REPLIED" : ticket.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        {lastMsg ? lastMsg.text : "No messages"}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Active Conversation */}
          <div className="lg:col-span-7 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] flex flex-col overflow-hidden">
            {selectedTicket ? (
              <>
                <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/30 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-md bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center shrink-0">
                      <UserIcon className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-[var(--text-heading)]">
                        {selectedTicket.userName}{" "}
                        <span className="text-[10px] font-mono text-[var(--text-muted)]">
                          ({selectedTicket.userRole})
                        </span>
                      </h3>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {selectedTicket.userEmail}
                      </p>
                    </div>
                  </div>

                  {canWrite && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStatusChange(selectedTicket.userId, "OPEN")}
                        className="px-2.5 py-1 rounded-md bg-amber-500/10 hover:bg-amber-500/20 text-amber-500 text-[10.5px] font-bold cursor-pointer transition-colors"
                      >
                        Mark Open
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatusChange(selectedTicket.userId, "RESOLVED")}
                        className="px-2.5 py-1 rounded-md bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 text-[10.5px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Resolve Ticket
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[390px]">
                  {selectedTicket.messages.map((m) => {
                    const isCrs = m.sender === "agent";
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isCrs ? "items-end" : "items-start"}`}
                      >
                        <div
                          className={`max-w-[82%] px-3.5 py-2.5 rounded-lg text-xs leading-relaxed ${
                            isCrs
                              ? "bg-[var(--primary)] text-white"
                              : "bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-heading)]"
                          }`}
                        >
                          <p className="text-[10px] font-bold opacity-80 mb-0.5">
                            {m.senderName}
                          </p>
                          <p className="whitespace-pre-wrap">{m.text}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {canWrite ? (
                  <form
                    onSubmit={handleSendReply}
                    className="p-3 border-t border-[var(--border-color)] flex items-center gap-2 bg-[var(--bg-secondary)]/20"
                  >
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Reply as Oversite Support..."
                      className="flex-1 h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                    />
                    <button
                      type="submit"
                      disabled={!replyText.trim() || sending}
                      className="h-9 px-4 rounded-md bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send Reply
                    </button>
                  </form>
                ) : (
                  <div className="p-3 border-t border-[var(--border-color)] text-center text-[11px] text-amber-500 font-semibold">
                    Read-Only Mode: Write access is required to reply to tickets.
                  </div>
                )}
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-[var(--text-muted)]">
                <MessageSquare className="w-7 h-7 mb-2 opacity-40" />
                Select a support conversation from the queue to view messages and respond.
              </div>
            )}
          </div>
        </div>
      ) : (
        /* FAQS MANAGEMENT TAB */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
                <HelpCircle className="w-3.5 h-3.5 text-[var(--primary)]" />
                Published Support FAQs ({faqs.length})
              </h2>
            </div>
            <div className="divide-y divide-[var(--border-color)]">
              {faqs.length === 0 ? (
                <p className="p-6 text-center text-xs text-[var(--text-muted)]">
                  No FAQs published yet.
                </p>
              ) : (
                faqs.map((f) => (
                  <div
                    key={f.id}
                    className="p-4 flex items-start justify-between gap-3 hover:bg-[var(--bg-secondary)]/30"
                  >
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-[var(--text-heading)]">{f.q}</p>
                      <p className="text-[11.5px] text-[var(--text-muted)] leading-relaxed">
                        {f.a}
                      </p>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setFaqToDelete(f)}
                        disabled={savingFaqs}
                        className="p-1.5 rounded-md text-red-500 hover:bg-red-500/10 cursor-pointer shrink-0"
                        title="Delete FAQ"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden h-fit">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-[var(--primary)]" />
                Add Support FAQ
              </h2>
            </div>
            <div className="p-4">
              {canWrite ? (
                <form onSubmit={handleAddFaq} className="space-y-3">
                  <div>
                    <label className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] block mb-1">
                      Question
                    </label>
                    <input
                      type="text"
                      value={newFaqQ}
                      onChange={(e) => setNewFaqQ(e.target.value)}
                      placeholder="e.g. How fast are field tasks dispatched?"
                      className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] block mb-1">
                      Official Answer
                    </label>
                    <textarea
                      rows={4}
                      value={newFaqA}
                      onChange={(e) => setNewFaqA(e.target.value)}
                      placeholder="Provide clear guidance for clients and field operatives..."
                      className="w-full p-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingFaqs}
                    className="w-full py-2.5 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {savingFaqs ? "Publishing..." : "Publish FAQ to /support"}
                  </button>
                </form>
              ) : (
                <div className="p-3 rounded-md bg-amber-500/10 text-amber-500 text-xs flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  Write access is required to create or modify Support FAQs.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(faqToDelete)}
        onCancel={() => setFaqToDelete(null)}
        onConfirm={handleConfirmDeleteFaq}
        title="Delete Support FAQ?"
        description={
          faqToDelete
            ? `Remove "${faqToDelete.q}" from the live /support helpdesk?`
            : ""
        }
        confirmLabel="Delete FAQ"
        loading={savingFaqs}
        variant="danger"
      />
    </div>
  );
}
