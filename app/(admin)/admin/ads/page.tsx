"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  Sparkles,
  Plus,
  RefreshCw,
  Search,
  Eye,
  MousePointerClick,
  Play,
  Pause,
  Pencil,
  Trash2,
  X,
  Upload,
  CheckCircle2,
  ExternalLink,
  Loader2,
} from "lucide-react";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

interface AdCampaign {
  id: string;
  title: string;
  subtitle: string | null;
  badgeText: string | null;
  sponsorName: string | null;
  imageUrl: string;
  ctaLabel: string | null;
  ctaUrl: string | null;
  audience: "ALL" | "USER" | "AGENT";
  placement: "DASHBOARD_HERO" | "DASHBOARD_INLINE" | "TASKS_BANNER";
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "EXPIRED";
  priority: number;
  startsAt: string | null;
  endsAt: string | null;
  impressionsCount: number;
  clicksCount: number;
  ctrPct: number;
  createdAt: string;
}

const EMPTY_FORM = {
  title: "",
  subtitle: "",
  badgeText: "Sponsored",
  sponsorName: "",
  imageUrl: "",
  ctaLabel: "Learn More",
  ctaUrl: "",
  audience: "ALL" as "ALL" | "USER" | "AGENT",
  placement: "DASHBOARD_HERO" as "DASHBOARD_HERO" | "DASHBOARD_INLINE" | "TASKS_BANNER",
  status: "ACTIVE" as "DRAFT" | "ACTIVE" | "PAUSED" | "EXPIRED",
  priority: 10,
  startsAt: "",
  endsAt: "",
};

export default function AdminAdsNetworkPage() {
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [summary, setSummary] = useState({
    totalCampaigns: 0,
    activeCampaigns: 0,
    totalImpressions: 0,
    totalClicks: 0,
    avgCtrPct: 0,
  });
  const [loading, setLoading] = useState(true);
  const [audienceFilter, setAudienceFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);

  // Delete confirm modal
  const [deleteTarget, setDeleteTarget] = useState<AdCampaign | null>(null);
  const [deleting, setDeleting] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const getAuthHeaders = (json = false): Record<string, string> => {
    const token =
      typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
    const h: Record<string, string> = {};
    if (json) h["Content-Type"] = "application/json";
    if (token) h["Authorization"] = `Bearer ${token}`;
    return h;
  };

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/admin/ads", {
        credentials: "include",
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setCampaigns(json.data.campaigns || []);
        if (json.data.summary) setSummary(json.data.summary);
      }
    } catch (err) {
      console.error("Failed to load ads:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCampaigns();
  }, [loadCampaigns]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (ad: AdCampaign) => {
    setEditingId(ad.id);
    setForm({
      title: ad.title,
      subtitle: ad.subtitle || "",
      badgeText: ad.badgeText || "Sponsored",
      sponsorName: ad.sponsorName || "",
      imageUrl: ad.imageUrl,
      ctaLabel: ad.ctaLabel || "Learn More",
      ctaUrl: ad.ctaUrl || "",
      audience: ad.audience,
      placement: ad.placement,
      status: ad.status,
      priority: ad.priority,
      startsAt: ad.startsAt ? ad.startsAt.slice(0, 16) : "",
      endsAt: ad.endsAt ? ad.endsAt.slice(0, 16) : "",
    });
    setModalOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "ads-banners");
      const res = await fetch("/api/v1/media/upload", {
        method: "POST",
        credentials: "include",
        headers: getAuthHeaders(),
        body: fd,
      });
      const json = await res.json();
      const uploadedUrl = json?.data?.url || json?.url;
      if (uploadedUrl) {
        setForm((prev) => ({ ...prev, imageUrl: uploadedUrl }));
        showToast("Banner image uploaded");
      } else {
        showToast(json?.error?.message || "Failed to upload banner image");
      }
    } catch {
      showToast("Upload failed. You can also paste an image URL.");
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.imageUrl.trim()) {
      showToast("Title and banner image URL are required.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        priority: Number(form.priority) || 10,
        startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
        endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
      };
      const url = editingId ? `/api/v1/admin/ads/${editingId}` : "/api/v1/admin/ads";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        credentials: "include",
        headers: getAuthHeaders(true),
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        showToast(editingId ? "Campaign updated" : "Campaign launched");
        setModalOpen(false);
        await loadCampaigns();
      } else {
        showToast(json?.error?.message || "Failed to save campaign");
      }
    } catch {
      showToast("Error saving campaign");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (ad: AdCampaign) => {
    const nextStatus = ad.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    try {
      const res = await fetch(`/api/v1/admin/ads/${ad.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: getAuthHeaders(true),
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (json.success) {
        showToast(`Campaign ${nextStatus === "ACTIVE" ? "activated" : "paused"}`);
        await loadCampaigns();
      }
    } catch {
      showToast("Failed to update status");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/v1/admin/ads/${deleteTarget.id}`, {
        method: "DELETE",
        credentials: "include",
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (json.success) {
        showToast("Campaign deleted");
        await loadCampaigns();
      }
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const filtered = campaigns.filter((c) => {
    if (audienceFilter !== "ALL" && c.audience !== audienceFilter) return false;
    if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        c.title.toLowerCase().includes(q) ||
        (c.sponsorName && c.sponsorName.toLowerCase().includes(q)) ||
        (c.subtitle && c.subtitle.toLowerCase().includes(q))
      );
    }
    return true;
  });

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
            <Sparkles className="w-3.5 h-3.5" />
            Monetization &amp; Campaigns
          </p>
          <h1 className="text-xl font-bold text-[var(--text-heading)] tracking-tight mt-0.5">
            Oversite Ads Network
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Create, schedule, and track live promotional banners for Client and Field Operative dashboards (Web &amp; Mobile).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadCampaigns}
            className="p-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Ad Campaign</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Active Campaigns
          </p>
          <p className="text-xl font-bold text-[var(--primary)] mt-1 tabular-nums">
            {summary.activeCampaigns}
            <span className="text-xs font-normal text-[var(--text-muted)] ml-1">
              / {summary.totalCampaigns}
            </span>
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Total Impressions
          </p>
          <p className="text-xl font-bold text-[var(--text-heading)] mt-1 tabular-nums">
            {summary.totalImpressions.toLocaleString()}
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Total Clicks
          </p>
          <p className="text-xl font-bold text-[var(--text-heading)] mt-1 tabular-nums">
            {summary.totalClicks.toLocaleString()}
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Average CTR
          </p>
          <p className="text-xl font-bold text-emerald-500 mt-1 tabular-nums">
            {summary.avgCtrPct}%
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search campaigns by title or sponsor..."
            className="w-full h-8 pl-8 pr-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={audienceFilter}
            onChange={(e) => setAudienceFilter(e.target.value)}
            className="h-8 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
          >
            <option value="ALL">All Audiences</option>
            <option value="USER">Clients (Users)</option>
            <option value="AGENT">Field Operatives</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-8 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="PAUSED">Paused</option>
            <option value="DRAFT">Draft</option>
            <option value="EXPIRED">Expired</option>
          </select>
        </div>
      </div>

      {/* Campaign List */}
      <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-[var(--text-muted)] flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--primary)]" />
            <span>Loading campaigns...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-[var(--text-heading)]">
              No ad campaigns found
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Create your first campaign to publish live sponsored banners to Client &amp; Operative dashboards.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-2 px-4 py-2 rounded-lg bg-[var(--primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Campaign
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-color)]">
            {filtered.map((ad) => (
              <div
                key={ad.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[var(--bg-secondary)]/30 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <img
                    src={ad.imageUrl}
                    alt={ad.title}
                    className="w-24 h-16 rounded-md object-cover border border-[var(--border-color)] shrink-0 bg-zinc-900"
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-[var(--text-heading)] truncate">
                        {ad.title}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase ${
                          ad.status === "ACTIVE"
                            ? "bg-emerald-500/15 text-emerald-500"
                            : ad.status === "PAUSED"
                              ? "bg-amber-500/15 text-amber-500"
                              : "bg-[var(--bg-secondary)] text-[var(--text-muted)]"
                        }`}
                      >
                        {ad.status}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[var(--primary)]/10 text-[var(--primary)] text-[9.5px] font-mono font-bold">
                        {ad.audience}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[9.5px] font-mono text-[var(--text-muted)]">
                        {ad.placement}
                      </span>
                    </div>
                    {ad.subtitle && (
                      <p className="text-[11.5px] text-[var(--text-muted)] line-clamp-1">
                        {ad.subtitle}
                      </p>
                    )}
                    <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)] flex-wrap">
                      {ad.sponsorName && <span>Sponsor: <strong>{ad.sponsorName}</strong></span>}
                      <span>Priority: <strong>{ad.priority}</strong></span>
                      {ad.ctaUrl && (
                        <span className="inline-flex items-center gap-1 text-[var(--primary)]">
                          <ExternalLink className="w-3 h-3" />
                          {ad.ctaUrl}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Metrics + Actions */}
                <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
                  <div className="flex items-center gap-4 text-xs tabular-nums">
                    <div className="text-right">
                      <p className="text-[10px] text-[var(--text-muted)] flex items-center gap-1 justify-end">
                        <Eye className="w-3 h-3" /> Views
                      </p>
                      <p className="font-bold text-[var(--text-heading)]">
                        {ad.impressionsCount.toLocaleString()}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] text-[var(--text-muted)] flex items-center gap-1 justify-end">
                        <MousePointerClick className="w-3 h-3" /> Clicks
                      </p>
                      <p className="font-bold text-[var(--text-heading)]">
                        {ad.clicksCount.toLocaleString()}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] text-[var(--text-muted)]">CTR</p>
                      <p className="font-bold text-emerald-500">{ad.ctrPct}%</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(ad)}
                      className="p-2 rounded-md bg-[var(--bg-secondary)] hover:bg-[var(--primary)]/15 text-[var(--text-heading)] cursor-pointer"
                      title={ad.status === "ACTIVE" ? "Pause campaign" : "Activate campaign"}
                    >
                      {ad.status === "ACTIVE" ? (
                        <Pause className="w-3.5 h-3.5 text-amber-500" />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-emerald-500" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(ad)}
                      className="p-2 rounded-md bg-[var(--bg-secondary)] hover:bg-[var(--primary)]/15 text-[var(--text-heading)] cursor-pointer"
                      title="Edit campaign"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(ad)}
                      className="p-2 rounded-md bg-[var(--bg-secondary)] hover:bg-red-500/15 text-red-500 cursor-pointer"
                      title="Delete campaign"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] shadow-2xl overflow-hidden my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--text-heading)]">
                {editingId ? "Edit Ad Campaign" : "Create New Ad Campaign"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-heading)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {/* Live Banner Preview */}
              {form.imageUrl && (
                <div className="relative h-36 rounded-xl overflow-hidden bg-zinc-900 border border-[var(--border-color)]">
                  <img
                    src={form.imageUrl}
                    alt="Preview"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-4 flex flex-col justify-end">
                    <span className="px-2 py-0.5 rounded-full bg-[var(--primary)] text-white text-[9.5px] font-bold uppercase w-fit mb-1">
                      {form.badgeText || "Sponsored"}
                    </span>
                    <p className="text-white font-bold text-sm leading-snug">
                      {form.title || "Campaign Headline Preview"}
                    </p>
                    {form.subtitle && (
                      <p className="text-white/80 text-[11px] line-clamp-1">{form.subtitle}</p>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Headline Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Zero-Commission Mortgage Pre-Approval"
                    className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Sponsor / Brand Name
                  </label>
                  <input
                    type="text"
                    value={form.sponsorName}
                    onChange={(e) => setForm({ ...form, sponsorName: e.target.value })}
                    placeholder="e.g. Oversite Partner Bank"
                    className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                  Subtitle / Description
                </label>
                <input
                  type="text"
                  value={form.subtitle}
                  onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                  placeholder="Short one-line value proposition..."
                  className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                  Banner Image URL * (or Upload)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    value={form.imageUrl}
                    onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                    placeholder="https://... or /assets/..."
                    className="flex-1 h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
                  />
                  <label className="h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] hover:border-[var(--primary)] text-xs font-semibold text-[var(--text-heading)] inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    {uploadingImg ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>Upload</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Badge Text
                  </label>
                  <input
                    type="text"
                    value={form.badgeText}
                    onChange={(e) => setForm({ ...form, badgeText: e.target.value })}
                    placeholder="Sponsored / Featured"
                    className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    CTA Button Label
                  </label>
                  <input
                    type="text"
                    value={form.ctaLabel}
                    onChange={(e) => setForm({ ...form, ctaLabel: e.target.value })}
                    placeholder="Learn More"
                    className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    CTA Link URL
                  </label>
                  <input
                    type="text"
                    value={form.ctaUrl}
                    onChange={(e) => setForm({ ...form, ctaUrl: e.target.value })}
                    placeholder="/billing or https://..."
                    className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Target Audience
                  </label>
                  <select
                    value={form.audience}
                    onChange={(e) => setForm({ ...form, audience: e.target.value as any })}
                    className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
                  >
                    <option value="ALL">All Users &amp; Agents</option>
                    <option value="USER">Clients (Users)</option>
                    <option value="AGENT">Field Operatives</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Placement
                  </label>
                  <select
                    value={form.placement}
                    onChange={(e) => setForm({ ...form, placement: e.target.value as any })}
                    className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
                  >
                    <option value="DASHBOARD_HERO">Dashboard Hero</option>
                    <option value="DASHBOARD_INLINE">Dashboard Inline</option>
                    <option value="TASKS_BANNER">Tasks Banner</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as any })}
                    className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="PAUSED">Paused</option>
                    <option value="DRAFT">Draft</option>
                    <option value="EXPIRED">Expired</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Priority
                  </label>
                  <input
                    type="number"
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })}
                    className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Start Date (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.startsAt}
                    onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
                    className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    End Date (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.endsAt}
                    onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
                    className="w-full h-9 px-3 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-heading)]"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-semibold text-[var(--text-heading)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? "Saving..." : editingId ? "Save Changes" : "Publish Campaign"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Ad Campaign?"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.title}" and its impression/click analytics?`
            : ""
        }
        confirmLabel="Delete Campaign"
        loading={deleting}
        variant="danger"
      />
    </div>
  );
}
