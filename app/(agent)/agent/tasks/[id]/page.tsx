"use client";

import React, { useState, useEffect, use, useRef } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { AgentTopNav } from "@/components/agent/AgentTopNav";
import { ResponsiveSelect } from "@/components/ui/ResponsiveSelect";
import { getModuleName } from "@/lib/utils";

const OpenFreeMapView = dynamic(() => import("@/components/OpenFreeMapView"), {
  ssr: false,
  loading: () => (
    <div className="h-[220px] rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-center text-xs text-[var(--text-muted)]">
      Loading property map...
    </div>
  ),
});
import {
  uploadAgentMedia,
  validateAgentUploadFile,
} from "@/lib/storage/agentUpload";
import { getStoredToken } from "@/lib/storage/clientStorage";
import {
  ArrowLeft,
  MapPin,
  Clock,
  Camera,
  CheckCircle2,
  Navigation,
  MessageSquare,
  X,
  Send,
  Check,
  FileCheck,
  Loader2,
  Plus,
  ShieldCheck,
  ListChecks,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

interface EvidenceSlot {
  key: string;
  label: string;
  required?: boolean;
  milestoneIndex?: number;
}

function resolveDisplayMediaUrl(rawUrl?: string | null, width?: number): string {
  if (!rawUrl) return "";
  if (
    rawUrl.startsWith("data:") ||
    rawUrl.startsWith("blob:") ||
    rawUrl.startsWith("/api/v1/media") ||
    rawUrl.startsWith("/")
  ) {
    return rawUrl;
  }
  if (rawUrl.includes(".amazonaws.com/")) {
    const wParam = width && width > 0 ? `&w=${Math.round(width)}` : "&w=480";
    return `/api/v1/media?url=${encodeURIComponent(rawUrl)}${wParam}`;
  }
  return rawUrl;
}

interface MilestoneItem {
  id: string;
  title: string;
  description?: string | null;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "OVERDUE";
  completionPct: number;
  mediaUrls?: string[];
  structuredData?: Record<string, string>;
  agentNote?: string | null;
  pendingApproval?: boolean;
}

interface BlueprintInputItem {
  field?: string;
  key?: string;
  label: string;
  type: string;
  required?: boolean;
  options?: string[];
  placeholder?: string;
  milestoneIndex?: number;
}

function partitionBlueprintByMilestones(
  milestonesList: MilestoneItem[],
  inputsList: BlueprintInputItem[],
  slotsList: EvidenceSlot[]
): {
  inputsByMilestone: Record<string, BlueprintInputItem[]>;
  slotsByMilestone: Record<string, EvidenceSlot[]>;
} {
  const inputsByMilestone: Record<string, BlueprintInputItem[]> = {};
  const slotsByMilestone: Record<string, EvidenceSlot[]> = {};

  milestonesList.forEach((m) => {
    inputsByMilestone[m.id] = [];
    slotsByMilestone[m.id] = [];
  });

  if (milestonesList.length === 0) {
    return { inputsByMilestone, slotsByMilestone };
  }

  const nonMediaInputs = inputsList.filter((inp) => inp.type !== "media");
  nonMediaInputs.forEach((inp, idx) => {
    let targetIdx = 0;
    if (typeof inp.milestoneIndex === "number") {
      targetIdx = Math.max(0, Math.min(milestonesList.length - 1, inp.milestoneIndex));
    } else {
      const prefixMatch = String(inp.label || "").match(/^(\d+)\.\s*/);
      if (prefixMatch) {
        const num = parseInt(prefixMatch[1], 10);
        targetIdx = Math.max(0, Math.min(milestonesList.length - 1, num - 1));
      } else {
        targetIdx = Math.min(
          milestonesList.length - 1,
          Math.floor((idx * milestonesList.length) / Math.max(1, nonMediaInputs.length))
        );
      }
    }
    const targetMilestone = milestonesList[targetIdx];
    if (targetMilestone) {
      inputsByMilestone[targetMilestone.id].push(inp);
    }
  });

  slotsList.forEach((slot, idx) => {
    const labelLower = `${slot.key} ${slot.label}`.toLowerCase();
    let targetIdx = 0;

    if (typeof slot.milestoneIndex === "number") {
      targetIdx = Math.max(0, Math.min(milestonesList.length - 1, slot.milestoneIndex));
    } else if (
      labelLower.includes("landmark") ||
      labelLower.includes("vicinity") ||
      labelLower.includes("policy") ||
      labelLower.includes("statutory")
    ) {
      const found = milestonesList.findIndex((m) =>
        `${m.title} ${m.description || ""}`.toLowerCase().match(/landmark|statutory|policy|vicinity/)
      );
      targetIdx = found >= 0 ? found : milestonesList.length - 1;
    } else if (
      labelLower.includes("community") ||
      labelLower.includes("street") ||
      labelLower.includes("neighbor")
    ) {
      const found = milestonesList.findIndex((m) =>
        `${m.title} ${m.description || ""}`.toLowerCase().match(/street|community|neighbor/)
      );
      targetIdx = found >= 0 ? found : Math.min(1, milestonesList.length - 1);
    } else if (
      labelLower.includes("front") ||
      labelLower.includes("perimeter") ||
      labelLower.includes("fence") ||
      labelLower.includes("gate") ||
      labelLower.includes("access") ||
      labelLower.includes("street_view")
    ) {
      targetIdx = 0;
    } else {
      targetIdx = Math.min(
        milestonesList.length - 1,
        Math.floor((idx * milestonesList.length) / Math.max(1, slotsList.length))
      );
    }

    const targetMilestone = milestonesList[targetIdx];
    if (targetMilestone) {
      slotsByMilestone[targetMilestone.id].push(slot);
    }
  });

  return { inputsByMilestone, slotsByMilestone };
}

interface ChatMsg {
  id: string;
  senderId: string;
  message: string | null;
  messageType: string;
  createdAt: string;
  parsedMilestone?: {
    milestoneTitle: string;
    stageDetails?: string;
    status: string;
    timestamp?: string;
  } | null;
}

function getEvidenceSlotsForModule(
  moduleType?: string,
  customSlots?: Array<string | EvidenceSlot>
): EvidenceSlot[] {
  if (Array.isArray(customSlots) && customSlots.length > 0) {
    return customSlots.map((slot, idx) => {
      if (typeof slot === "string") {
        return {
          key: `slot_${idx}_${slot.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
          label: slot,
          required: true,
        };
      }
      return {
        key: slot.key || `slot_${idx}`,
        label: slot.label || slot.key || `Evidence #${idx + 1}`,
        required: slot.required ?? true,
        milestoneIndex: slot.milestoneIndex,
      };
    });
  }

  switch (moduleType) {
    case "QUICK_ERRANDS":
      return [
        { key: "pickup_location", label: "Pickup / Target Site", required: true },
        { key: "item_verification", label: "Item / Document Proof", required: true },
        { key: "merchant_receipt", label: "Official Receipt / Waybill", required: false },
        { key: "handover_proof", label: "Delivery & Handover Photo", required: true },
      ];
    case "PROJECT_WATCH":
      return [
        { key: "substructure", label: "Foundation & Substructure", required: true },
        { key: "columns_rebar", label: "Columns & Reinforcement", required: true },
        { key: "superstructure", label: "Blockwork & Lintels", required: true },
        { key: "roofing_drainage", label: "Roofing & Parapet", required: false },
        { key: "material_stock", label: "On-Site Material Stock", required: false },
        { key: "site_signboard", label: "Project & Engineer Signboard", required: true },
      ];
    case "DUE_DILIGENCE":
      return [
        { key: "registry_stamp", label: "Registry / Bureau Search Stamp", required: true },
        { key: "survey_beacons", label: "Cadastral Survey Beacons", required: true },
        { key: "site_signage", label: "Property / Corporate Signage", required: true },
        { key: "boundary_context", label: "Boundary & Access Context", required: true },
      ];
    case "LEGAL_ADVISORY":
    case "LAW_ENFORCEMENT":
      return [
        { key: "certified_copy", label: "Certified True Copy (CTC)", required: true },
        { key: "official_seal", label: "Official Stamp & Seal", required: true },
        { key: "filing_receipt", label: "Statutory Filing Receipt", required: true },
        { key: "site_verification", label: "On-Site Verification Proof", required: false },
      ];
    case "PROPERTY_OVERSITE":
    default:
      return [
        { key: "front_elevation", label: "Front Elevation", required: true },
        { key: "perimeter_gate", label: "Perimeter & Gate", required: true },
        { key: "access_road", label: "Access Road & Street View", required: true },
        { key: "vicinity_landmarks", label: "Surrounding Vicinity & Landmarks", required: false },
      ];
  }
}

export default function AgentTaskExecutionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const taskId = resolvedParams.id;
  const [task, setTask] = useState<any>(null);
  const [isLoadingTask, setIsLoadingTask] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  // Step state: 1 = Task Overview & Map, 2 = Evidence & Milestones, 3 = Review & Submit, 4 = Complete
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);
  const [isSharingLocation, setIsSharingLocation] = useState(false);
  const [agentCoords, setAgentCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [roadRouteInfo, setRoadRouteInfo] = useState<{
    distanceMeters: number;
    durationSeconds: number;
    isRoadRoute: boolean;
  } | null>(null);
  const locationWatchRef = useRef<number | null>(null);
  const lastLocationPushRef = useRef<number>(0);

  // Dynamic Evidence & Milestones
  const [extraSlots, setExtraSlots] = useState<EvidenceSlot[]>([]);
  const [capturedPhotos, setCapturedPhotos] = useState<Record<string, { url: string; previewUrl: string }>>({});
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [milestones, setMilestones] = useState<MilestoneItem[]>([]);
  const [updatingMilestoneId, setUpdatingMilestoneId] = useState<string | null>(null);
  const [expandedMilestoneId, setExpandedMilestoneId] = useState<string | null>(null);
  const [milestoneNotes, setMilestoneNotes] = useState<Record<string, string>>({});
  const [milestoneMedia, setMilestoneMedia] = useState<Record<string, string[]>>({});
  const [uploadingMilestoneId, setUploadingMilestoneId] = useState<string | null>(null);
  const activeMilestoneUploadRef = useRef<string | null>(null);
  const milestoneFileInputRef = useRef<HTMLInputElement>(null);

  // Step 3 Structured Report State
  const [verificationVerdict, setVerificationVerdict] = useState<string>("Verified & Satisfactory");
  const [agentNotes, setAgentNotes] = useState("");
  const [structuredInputValues, setStructuredInputValues] = useState<Record<string, string>>({});
  const [checkedDeliverables, setCheckedDeliverables] = useState<Record<number, boolean>>({});
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  const draftStorageKey = `oversite_agent_task_draft_${taskId}`;

  // Restore saved draft (photos, structured inputs, deliverables, notes) on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(draftStorageKey);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && typeof saved === "object") {
        if (saved.capturedPhotos && typeof saved.capturedPhotos === "object") {
          const restored: Record<string, { url: string; previewUrl: string }> = {};
          for (const [k, v] of Object.entries(saved.capturedPhotos as Record<string, any>)) {
            if (v?.url) {
              restored[k] = {
                url: v.url,
                previewUrl: resolveDisplayMediaUrl(v.url),
              };
            }
          }
          setCapturedPhotos(restored);
        }
        if (Array.isArray(saved.extraSlots)) setExtraSlots(saved.extraSlots);
        if (saved.verificationVerdict) setVerificationVerdict(saved.verificationVerdict);
        if (typeof saved.agentNotes === "string") setAgentNotes(saved.agentNotes);
        if (saved.structuredInputValues && typeof saved.structuredInputValues === "object") {
          setStructuredInputValues(saved.structuredInputValues);
        }
        if (saved.checkedDeliverables && typeof saved.checkedDeliverables === "object") {
          setCheckedDeliverables(saved.checkedDeliverables);
        }
      }
    } catch {
      // Ignore malformed draft
    }
  }, [draftStorageKey]);

  const persistDraftToStorage = (
    overrides?: Partial<{
      capturedPhotos: Record<string, { url: string; previewUrl: string }>;
      extraSlots: EvidenceSlot[];
      verificationVerdict: string;
      agentNotes: string;
      structuredInputValues: Record<string, string>;
      checkedDeliverables: Record<number, boolean>;
    }>
  ) => {
    if (typeof window === "undefined") return;
    try {
      const photosToSave = overrides?.capturedPhotos ?? capturedPhotos;
      const serializablePhotos: Record<string, { url: string; previewUrl: string }> = {};
      for (const [k, v] of Object.entries(photosToSave)) {
        if (v?.url) {
          serializablePhotos[k] = { url: v.url, previewUrl: v.url };
        }
      }
      localStorage.setItem(
        draftStorageKey,
        JSON.stringify({
          capturedPhotos: serializablePhotos,
          extraSlots: overrides?.extraSlots ?? extraSlots,
          verificationVerdict: overrides?.verificationVerdict ?? verificationVerdict,
          agentNotes: overrides?.agentNotes ?? agentNotes,
          structuredInputValues: overrides?.structuredInputValues ?? structuredInputValues,
          checkedDeliverables: overrides?.checkedDeliverables ?? checkedDeliverables,
          updatedAt: new Date().toISOString(),
        })
      );
    } catch {
      // Ignore storage quota issues
    }
  };

  const handleSaveDraft = () => {
    persistDraftToStorage();
    showToast("Draft progress & captured media saved.");
  };

  const deriveSeverityFromVerdict = (verdict: string): "LOW" | "MEDIUM" | "HIGH" => {
    if (verdict.includes("Discrepancy") || verdict.includes("Encroachment")) return "HIGH";
    if (verdict.includes("Minor") || verdict.includes("Incomplete")) return "MEDIUM";
    return "LOW";
  };

  // Real-time Task Chat Modal State
  const [showMessageModal, setShowMessageModal] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMsg[]>([]);
  const [isSendingChat, setIsSendingChat] = useState(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const activePhotoSlotRef = useRef<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Load Task & Milestones
  useEffect(() => {
    let isMounted = true;
    async function loadTask() {
      try {
        const token = await getStoredToken();
        if (token) {
          try {
            const payload = JSON.parse(atob(token.split(".")[1]));
            if (isMounted) setCurrentUserId(payload.sub);
          } catch { }
        }

        const res = await fetch(`/api/v1/tasks/${taskId}`, {
          credentials: "include",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data && isMounted) {
            setTask(json.data);
            if (Array.isArray(json.data.milestones)) {
              setMilestones(json.data.milestones);
              const initialMedia: Record<string, string[]> = {};
              const initialNotes: Record<string, string> = {};
              const serverStructuredValues: Record<string, string> = {};
              json.data.milestones.forEach((m: any) => {
                if (Array.isArray(m.mediaUrls) && m.mediaUrls.length > 0) {
                  initialMedia[m.id] = m.mediaUrls;
                }
                if (m.agentNote) {
                  initialNotes[m.id] = m.agentNote;
                }
                if (m.structuredData && typeof m.structuredData === "object") {
                  Object.entries(m.structuredData as Record<string, unknown>).forEach(([k, v]) => {
                    if (v !== undefined && v !== null && String(v).trim() !== "") {
                      serverStructuredValues[k] = String(v);
                    }
                  });
                }
              });
              setMilestoneMedia(initialMedia);
              setMilestoneNotes(initialNotes);
              if (Object.keys(serverStructuredValues).length > 0) {
                setStructuredInputValues((prev) => ({
                  ...serverStructuredValues,
                  ...prev,
                }));
              }
              if (json.data.milestones[0]?.id) {
                setExpandedMilestoneId(json.data.milestones[0].id);
              }
            }
          }
        }
      } catch {
        // Fallback
      } finally {
        if (isMounted) setIsLoadingTask(false);
      }
    }
    loadTask();
    return () => {
      isMounted = false;
    };
  }, [taskId]);

  // Load Chat Messages + Real-Time SSE & Polling Sync when modal is open
  useEffect(() => {
    if (!showMessageModal) return;
    let isMounted = true;

    async function loadChat() {
      try {
        const token = await getStoredToken();
        const res = await fetch(`/api/v1/chat/${taskId}/messages`, {
          credentials: "include",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.data) && isMounted) {
            const mapped: ChatMsg[] = json.data.map((m: any) => {
              let parsedMilestone = null;
              if (m.messageType === "MILESTONE_UPDATE" && m.message) {
                try {
                  parsedMilestone = JSON.parse(m.message);
                } catch { }
              }
              return {
                id: m.id,
                senderId: m.senderId,
                message: m.message,
                messageType: m.messageType || "TEXT",
                createdAt: m.createdAt,
                parsedMilestone,
              };
            });
            setChatMessages(mapped);
          }
        }
      } catch { }
    }

    loadChat();

    const token =
      typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
    const streamUrl = `/api/v1/chat/${taskId}/stream${token ? `?token=${encodeURIComponent(token)}` : ""
      }`;

    let es: EventSource | null = null;
    try {
      es = new EventSource(streamUrl);
      const onUpdate = () => {
        loadChat();
      };
      es.addEventListener("message", onUpdate);
      es.addEventListener("message_moderated", onUpdate);
    } catch {
      // Fallback polling below
    }

    const pollInterval = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        loadChat();
      }
    }, 3000);

    return () => {
      isMounted = false;
      if (es) es.close();
      clearInterval(pollInterval);
    };
  }, [showMessageModal, taskId]);

  const baseSlots = getEvidenceSlotsForModule(
    task?.moduleType,
    (task?.executionBlueprint?.evidenceSlots ||
      task?.formData?.requiredEvidence) as Array<string | EvidenceSlot> | undefined
  );
  const allEvidenceSlots = [...baseSlots, ...extraSlots];

  const isMultiMilestoneTask =
    task?.executionBlueprint?.usesMilestones === true && milestones.length > 0;

  const { inputsByMilestone, slotsByMilestone } = partitionBlueprintByMilestones(
    milestones,
    (task?.executionBlueprint?.expectedAgentInputs || []) as BlueprintInputItem[],
    allEvidenceSlots
  );

  const agentPayoutNgn =
    task?.agentPayoutNgn !== undefined && task?.agentPayoutNgn !== null
      ? Number(task.agentPayoutNgn)
      : task?.priceNgn
        ? Number(task.priceNgn)
        : 0;

  const isPropertyOversiteTask =
    task?.moduleType === "PROPERTY_OVERSITE" ||
    Boolean(task?.formData?.isPropertyIntelTask);

  const clientDisplayName = isPropertyOversiteTask
    ? "Oversite"
    : task?.clientName ||
    task?.formData?.contactName ||
    task?.formData?.clientName ||
    "Oversite Client";

  const getInitials = (name: string) => {
    const parts = name.trim().split(" ");
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  // Clean up geolocation watch on unmount
  useEffect(() => {
    return () => {
      if (locationWatchRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
        navigator.geolocation.clearWatch(locationWatchRef.current);
      }
    };
  }, []);

  const pushLiveLocation = async (latitude: number, longitude: number, accuracy?: number) => {
    try {
      const token = await getStoredToken();
      await fetch(`/api/v1/tasks/${taskId}/location`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ latitude, longitude, accuracy }),
      });
    } catch {
      // Non-blocking background sync
    }
  };

  const handleToggleLiveLocation = async () => {
    if (isSharingLocation) {
      if (locationWatchRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
        navigator.geolocation.clearWatch(locationWatchRef.current);
        locationWatchRef.current = null;
      }
      setIsSharingLocation(false);
      setAgentCoords(null);
      setRoadRouteInfo(null);
      try {
        const token = await getStoredToken();
        await fetch(`/api/v1/tasks/${taskId}/location`, {
          method: "DELETE",
          credentials: "include",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
      } catch {}
      showToast("Live location sharing stopped.");
      return;
    }

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      showToast("Geolocation is not supported on this device.");
      return;
    }

    setIsSharingLocation(true);
    showToast("Sharing live location with Operations & client...");

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        setAgentCoords({ latitude, longitude });
        const now = Date.now();
        if (now - lastLocationPushRef.current >= 8000) {
          lastLocationPushRef.current = now;
          pushLiveLocation(latitude, longitude, accuracy);
        }
      },
      () => {
        showToast("Unable to access GPS. Please allow location permissions.");
        setIsSharingLocation(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
    locationWatchRef.current = watchId;
  };

  const handleTriggerMilestonePhoto = (milestoneId: string) => {
    if (uploadingMilestoneId) return;
    activeMilestoneUploadRef.current = milestoneId;
    if (milestoneFileInputRef.current) {
      milestoneFileInputRef.current.value = "";
      milestoneFileInputRef.current.click();
    }
  };

  const handleMilestoneFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    const mId = activeMilestoneUploadRef.current;
    if (!file || !mId) return;

    const validationError = validateAgentUploadFile(file, { allowPdf: false });
    if (validationError) {
      showToast(validationError);
      return;
    }

    setUploadingMilestoneId(mId);
    try {
      const uploaded = await uploadAgentMedia(file, "evidence");
      setMilestoneMedia((prev) => ({
        ...prev,
        [mId]: [...(prev[mId] || []), uploaded.url || uploaded.previewUrl],
      }));
      showToast("Photo attached to milestone");
    } catch {
      showToast("Failed to attach photo to milestone");
    } finally {
      setUploadingMilestoneId(null);
      activeMilestoneUploadRef.current = null;
    }
  };

  const handleMilestoneAction = async (
    m: MilestoneItem,
    feedbackType: "REPORT" | "SUBMISSION"
  ) => {
    if (updatingMilestoneId) return;
    const noteText = (milestoneNotes[m.id] || "").trim();
    const stageInputs = inputsByMilestone[m.id] || [];
    const stageSlots = slotsByMilestone[m.id] || [];

    // Collect this milestone's filled structured inputs
    const stageStructuredData: Record<string, string> = {};
    let filledFieldCount = 0;
    stageInputs.forEach((inp, idx) => {
      const fk = inp.field || inp.key || `input_${idx}`;
      const val = (structuredInputValues[fk] || "").trim();
      if (val) {
        stageStructuredData[fk] = val;
        filledFieldCount++;
      }
    });

    // Collect this milestone's captured slot photos + extra milestone photos
    const slotPhotoUrls = stageSlots
      .map((s) => capturedPhotos[s.key]?.url)
      .filter((u): u is string => Boolean(u));
    const attachedUrls = Array.from(new Set([...(milestoneMedia[m.id] || []), ...slotPhotoUrls]));

    if (feedbackType === "REPORT" && !noteText && filledFieldCount === 0 && attachedUrls.length === 0) {
      showToast("Fill at least one field, attach a photo, or enter a note/request first.");
      return;
    }

    if (feedbackType === "SUBMISSION" && filledFieldCount === 0 && attachedUrls.length === 0 && !noteText) {
      showToast("Please fill in this milestone's data or attach a note before submitting.");
      return;
    }

    const totalStageFields = stageInputs.length;

    setUpdatingMilestoneId(m.id);
    try {
      const token = await getStoredToken();
      const autoSummaryNote =
        noteText ||
        (feedbackType === "SUBMISSION"
          ? `${m.title}: ${filledFieldCount}/${totalStageFields} fields completed with ${attachedUrls.length} photo(s).`
          : `Update on ${m.title}: ${filledFieldCount}/${totalStageFields} fields filled.`);

      const res = await fetch(`/api/v1/tasks/${taskId}/milestones`, {
        method: "PATCH",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          milestoneId: m.id,
          status: feedbackType === "SUBMISSION" ? "COMPLETED" : "IN_PROGRESS",
          feedbackType,
          note: autoSummaryNote,
          mediaUrls: attachedUrls,
          structuredData: stageStructuredData,
          completionPct:
            totalStageFields > 0
              ? Math.round((filledFieldCount / totalStageFields) * 100)
              : feedbackType === "SUBMISSION"
                ? 100
                : 50,
        }),
      });

      if (res.ok) {
        persistDraftToStorage();
        setMilestones((prev) =>
          prev.map((item) =>
            item.id === m.id
              ? {
                ...item,
                status: "IN_PROGRESS",
                pendingApproval: feedbackType === "SUBMISSION",
                mediaUrls: attachedUrls,
                structuredData: { ...(item.structuredData || {}), ...stageStructuredData },
                agentNote: noteText || item.agentNote,
              }
              : item
          )
        );
        showToast(
          feedbackType === "REPORT"
            ? "Update & question sent to Operations."
            : "Milestone submitted for review!"
        );
      } else {
        showToast("Could not send milestone update.");
      }
    } catch {
      showToast("Network error while sending milestone feedback.");
    } finally {
      setUpdatingMilestoneId(null);
    }
  };

  const handleAddExtraSlot = () => {
    const idx = extraSlots.length + 1;
    const newSlot: EvidenceSlot = {
      key: `extra_evidence_${idx}`,
      label: `Additional Evidence #${idx}`,
      required: false,
    };
    setExtraSlots((prev) => [...prev, newSlot]);
  };

  const handleSendMessage = async () => {
    if (!chatInput.trim() || isSendingChat) return;
    const text = chatInput.trim();
    setChatInput("");
    setIsSendingChat(true);

    const optimistic: ChatMsg = {
      id: `opt-${Date.now()}`,
      senderId: currentUserId || "me",
      message: text,
      messageType: "TEXT",
      createdAt: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, optimistic]);

    try {
      const token = await getStoredToken();
      await fetch(`/api/v1/chat/${taskId}/messages`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          message: text,
          messageType: "TEXT",
        }),
      });
      showToast("Message delivered to client feed");
    } catch {
      showToast("Failed to send message");
    } finally {
      setIsSendingChat(false);
    }
  };

  const handleTriggerPhotoPicker = (field: string) => {
    if (uploadingSlot) return;
    activePhotoSlotRef.current = field;
    if (photoInputRef.current) {
      photoInputRef.current.value = "";
      photoInputRef.current.click();
    }
  };

  const handleEvidenceFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    const slot = activePhotoSlotRef.current;
    if (!file || !slot) return;

    const validationError = validateAgentUploadFile(file, { allowPdf: false });
    if (validationError) {
      showToast(validationError);
      return;
    }

    setUploadingSlot(slot);
    try {
      const uploaded = await uploadAgentMedia(file, "evidence");
      const stableUrl = uploaded.url || uploaded.previewUrl;
      setCapturedPhotos((prev) => {
        const next = {
          ...prev,
          [slot]: { url: stableUrl, previewUrl: uploaded.previewUrl || stableUrl },
        };
        persistDraftToStorage({ capturedPhotos: next });
        return next;
      });
      const slotLabel = allEvidenceSlots.find((s) => s.key === slot)?.label || slot;
      showToast(
        uploaded.storedOnServer
          ? `Uploaded "${slotLabel}"`
          : `Captured "${slotLabel}"`
      );
    } catch {
      showToast("Failed to upload photo. Please try again.");
    } finally {
      setUploadingSlot(null);
      activePhotoSlotRef.current = null;
    }
  };

  const handleRemovePhoto = (field: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCapturedPhotos((prev) => {
      const next = { ...prev };
      delete next[field];
      persistDraftToStorage({ capturedPhotos: next });
      return next;
    });
  };

  const handleSubmitFinalReport = async () => {
    if (isSubmittingReport) return;
    setIsSubmittingReport(true);
    showToast("Submitting inspection report...");

    try {
      const token = await getStoredToken();
      const slotMediaPayload = Object.entries(capturedPhotos).map(([slot, val]) => {
        const slotLabel = allEvidenceSlots.find((s) => s.key === slot)?.label || slot;
        return {
          url: val.url,
          type: "image",
          caption: slotLabel,
        };
      });

      const seenUrls = new Set(slotMediaPayload.map((m) => m.url));
      const milestoneMediaPayload: Array<{ url: string; type: string; caption: string }> = [];
      for (const m of milestones) {
        const urls = milestoneMedia[m.id] || [];
        urls.forEach((u, idx) => {
          if (u && !seenUrls.has(u)) {
            seenUrls.add(u);
            milestoneMediaPayload.push({
              url: u,
              type: "image",
              caption: `${m.title} — Photo ${idx + 1}`,
            });
          }
        });
      }

      const mediaPayload = [...slotMediaPayload, ...milestoneMediaPayload];
      const computedSeverity = deriveSeverityFromVerdict(verificationVerdict);

      const structuredSummary = agentNotes.trim()
        ? `[Verdict: ${verificationVerdict}] ${agentNotes.trim()}`
        : `[Verdict: ${verificationVerdict}] Completed field verification for ${task?.title || "assignment"
        } at ${task?.locationAddress || "target site"} with ${mediaPayload.length} geo-tagged evidence captures.`;

      const res = await fetch(`/api/v1/tasks/${taskId}/reports`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          summary: structuredSummary,
          findings: agentNotes.trim() || structuredSummary,
          severity: computedSeverity,
          checklist: (task?.executionBlueprint?.deliverablesChecklist || []).map(
            (item: string, idx: number) => ({
              label: item,
              checked: Boolean(checkedDeliverables[idx]),
            })
          ),
          completionPct: 100,
          media: mediaPayload,
          metadata: {
            structuredInputs: structuredInputValues,
            deliverablesCompleted: checkedDeliverables,
            verdict: verificationVerdict,
          },
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) {
        showToast(
          json?.error?.message || "Failed to submit report. Please try again."
        );
        return;
      }

      if (typeof window !== "undefined") {
        localStorage.removeItem(draftStorageKey);
      }
      setCurrentStep(4);
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const moduleBadgeLabel = (task?.moduleType || "FIELD_MISSION").replace(/_/g, " ");
  const displayTaskTitle = (task?.title || "Field Task").replace(
    /^(Property\s+Oversig?ht|Property\s+Oversite|Due\s+Diligence|Project\s+Watch|Document\s+Processing|Quick\s+Errands?|Legal\s+Advisory|Law\s+Enforcement|Vulnerability\s+Test)\s*[:\-–—]\s*/i,
    ""
  ).trim() || task?.title || "Field Task";

  return (
    <div className="space-y-4 max-w-full pb-12" data-task-id={taskId}>
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[100] bg-[var(--bg-card)] text-[var(--text-heading)] border border-[var(--border-color)] font-semibold text-xs px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2 backdrop-blur-md animate-in fade-in slide-in-from-top-4 duration-200">
          <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header */}
      <AgentTopNav
        showBack={true}
        backHref="/agent/tasks"
        title={task?.moduleType ? getModuleName(task.moduleType) : "Field Task"}
      />

      {/* STEP NAVIGATION (Modern segmented switcher for steps 1-3) */}
      {currentStep < 4 && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-card)] shadow-xs flex-1 max-w-md">
            {(
              [
                { num: 1 as const, label: "Overview" },
                { num: 2 as const, label: isMultiMilestoneTask ? "Milestones" : "Evidence" },
                { num: 3 as const, label: "Review" },
              ] as const
            ).map((tab) => {
              const active = currentStep === tab.num;
              const completed = currentStep > tab.num;
              return (
                <button
                  key={tab.num}
                  type="button"
                  onClick={() => {
                    persistDraftToStorage();
                    setCurrentStep(tab.num);
                  }}
                  className={`flex-1 py-2 px-3 rounded-lg text-[13px] font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    active
                      ? "bg-[var(--primary)] text-white shadow-xs"
                      : completed
                        ? "text-[var(--primary)] hover:bg-[var(--bg-secondary)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--bg-secondary)]"
                  }`}
                >
                  <span
                    className={`w-4.5 h-4.5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                      active
                        ? "bg-white/20 text-white"
                        : completed
                          ? "bg-[var(--primary)]/15 text-[var(--primary)]"
                          : "bg-[var(--bg-secondary)] text-[var(--text-muted)]"
                    }`}
                  >
                    {tab.num}
                  </span>
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={handleSaveDraft}
            className="text-[13px] font-semibold text-[var(--primary)] hover:underline shrink-0 px-2 py-1 cursor-pointer"
          >
            Save Draft
          </button>
        </div>
      )}

      {/* Clean Assignment Subheader + Share Live Location Action */}
      <div className="bg-[var(--bg-card)] rounded-xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="text-[17px] font-bold text-[var(--text-heading)] leading-snug">
            {displayTaskTitle}
          </h3>
          {task?.locationAddress && (
            <p className="text-[13px] text-[var(--text-muted)] flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 shrink-0 text-[var(--primary)]" />
              <span className="truncate">{task.locationAddress}</span>
            </p>
          )}
        </div>

        {currentStep < 4 && (
          <button
            type="button"
            onClick={handleToggleLiveLocation}
            className={`px-3.5 py-2.5 rounded-lg text-[13px] font-semibold inline-flex items-center gap-2 shrink-0 transition-colors cursor-pointer ${
              isSharingLocation
                ? "bg-amber-500/15 text-amber-400"
                : "bg-[var(--bg-secondary)] text-[var(--text-heading)] hover:bg-[var(--border-color)]/50"
            }`}
          >
            {isSharingLocation ? (
              <>
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                <span>Live Location On</span>
              </>
            ) : (
              <>
                <Navigation className="w-4 h-4 text-[var(--primary)]" />
                <span>Share Live Location</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* STEP 1: TASK OVERVIEW & PROPERTY MAP (Non-blocking — no forced arrival gate) */}
      {currentStep === 1 && (
        <div className="space-y-4">
          {/* Interactive Property Map (shown when task has property coordinates or address) */}
          {(task?.locationLat || task?.locationLng || task?.locationAddress) && (() => {
            const propLat = Number(task?.locationLat) || 6.4281;
            const propLng = Number(task?.locationLng) || 3.4219;
            const mapMarkers = [
              {
                id: "property",
                latitude: propLat,
                longitude: propLng,
                title: displayTaskTitle,
                description: task?.locationAddress || "Property Location",
                color: "#10b981",
              },
              ...(agentCoords
                ? [
                    {
                      id: "agent-live",
                      latitude: agentCoords.latitude,
                      longitude: agentCoords.longitude,
                      title: "Your Live Location",
                      description: "Active GPS broadcast",
                      color: "#3b82f6",
                    },
                  ]
                : []),
            ];

            const googleMapsUrl =
              task?.locationLat && task?.locationLng
                ? `https://www.google.com/maps/dir/?api=1&destination=${propLat},${propLng}`
                : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    task?.locationAddress || displayTaskTitle
                  )}`;

            const fallbackDistanceMeters = agentCoords
              ? (() => {
                  const R = 6371e3;
                  const toRad = (deg: number) => (deg * Math.PI) / 180;
                  const dLat = toRad(propLat - agentCoords.latitude);
                  const dLon = toRad(propLng - agentCoords.longitude);
                  const a =
                    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                    Math.cos(toRad(agentCoords.latitude)) *
                      Math.cos(toRad(propLat)) *
                      Math.sin(dLon / 2) *
                      Math.sin(dLon / 2);
                  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
                })()
              : null;

            const effectiveDistanceMeters =
              roadRouteInfo?.distanceMeters ?? fallbackDistanceMeters;

            const travelEstimateLabel =
              effectiveDistanceMeters !== null
                ? (() => {
                    if (effectiveDistanceMeters <= 300) return "On site";
                    if (roadRouteInfo?.durationSeconds) {
                      const mins = Math.max(1, Math.round(roadRouteInfo.durationSeconds / 60));
                      if (mins < 60) return `~${mins} mins drive`;
                      const hrs = Math.floor(mins / 60);
                      const rem = mins % 60;
                      return rem > 0 ? `~${hrs}h ${rem}m drive` : `~${hrs}h drive`;
                    }
                    const roadMeters = effectiveDistanceMeters * 1.3;
                    if (roadMeters < 1000) {
                      const mins = Math.max(1, Math.round(roadMeters / 80));
                      return `~${mins} min walk`;
                    }
                    const driveMins = Math.max(2, Math.round((roadMeters / 1000 / 28) * 60));
                    if (driveMins < 60) return `~${driveMins} mins drive`;
                    const hrs = Math.floor(driveMins / 60);
                    const rem = driveMins % 60;
                    return rem > 0 ? `~${hrs}h ${rem}m drive` : `~${hrs}h drive`;
                  })()
                : null;

            const distanceText =
              effectiveDistanceMeters !== null
                ? effectiveDistanceMeters < 1000
                  ? `${effectiveDistanceMeters} m`
                  : `${(effectiveDistanceMeters / 1000).toFixed(1)} km`
                : null;

            return (
              <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 border-b border-[var(--border-color)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-heading)]">
                    <MapPin className="w-3.5 h-3.5 text-[var(--primary)]" />
                    <span>Property Location</span>
                    {agentCoords && (
                      <span className="ml-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-bold inline-flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                        Live
                      </span>
                    )}
                  </div>
                </div>
                <OpenFreeMapView
                  latitude={propLat}
                  longitude={propLng}
                  zoom={14}
                  height="240px"
                  markers={mapMarkers}
                  route={
                    agentCoords
                      ? {
                          from: agentCoords,
                          to: { latitude: propLat, longitude: propLng },
                          color: "#ef4444",
                        }
                      : null
                  }
                  onRouteComputed={setRoadRouteInfo}
                  showControls={true}
                />
                {/* Realtime Distance & ETA Footnote */}
                <div className="px-4 py-2.5 border-t border-[var(--border-color)] bg-[var(--bg-secondary)]/60 flex items-center justify-between gap-2 text-[11.5px]">
                  {distanceText && travelEstimateLabel ? (
                    <>
                      <span className="text-[var(--text-heading)] font-semibold flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
                        <span>Road Distance: {distanceText}</span>
                      </span>
                      <span className="text-[var(--text-muted)] font-medium flex items-center gap-1">
                        <Clock className="w-3 h-3 text-[var(--primary)]" />
                        <span>Est. {travelEstimateLabel}</span>
                      </span>
                    </>
                  ) : (
                    <span className="text-[var(--text-muted)]">
                      Turn on <strong className="text-[var(--text-heading)]">Share Live Location</strong> to view road path, live distance, and estimated travel time.
                    </span>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Task Summary Card */}
          <div className="bg-[var(--bg-card)] rounded-xl p-4 sm:p-5 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]/60">
              <span className="text-[13px] text-[var(--text-muted)] font-medium">Payout</span>
              <span className="text-lg font-bold text-[var(--primary)]">
                ₦{agentPayoutNgn.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]/60">
              <span className="text-[13px] text-[var(--text-muted)] font-medium">Client</span>
              <span className="text-[13px] font-semibold text-[var(--text-heading)]">{clientDisplayName}</span>
            </div>
            <div>
              <span className="text-[13px] text-[var(--text-muted)] font-medium block mb-1.5">Task Brief</span>
              <p className="text-sm text-[var(--text-body)] leading-relaxed whitespace-pre-line">
                {task?.executionBlueprint?.operationalBrief ||
                  task?.instructions ||
                  task?.description ||
                  "Complete all required deliverables and milestones as specified."}
              </p>
            </div>
          </div>

          {/* Bottom Action Bar */}
          <div className="flex items-center gap-3 pt-1">
            <Link
              href={`/agent/messages/${taskId}`}
              className="bg-[var(--bg-card)] hover:bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-heading)] font-semibold text-xs px-5 py-3 rounded-lg flex items-center gap-2 cursor-pointer transition-colors"
            >
              <MessageSquare className="w-4 h-4 text-[var(--primary)]" />
              <span>Message</span>
            </Link>
            <button
              type="button"
              onClick={() => setCurrentStep(2)}
              className="flex-1 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-bold text-sm py-3 px-6 rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs"
            >
              <span>{isMultiMilestoneTask ? "Go to Milestones" : "Start Task"}</span>
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: MODULAR EVIDENCE & MILESTONE PROGRESSION */}
      {currentStep === 2 && (
        <div className="space-y-4">
          {/* Shared Hidden File Inputs for Slot Evidence & Extra Milestone Photos */}
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleEvidenceFileChange}
          />
          <input
            ref={milestoneFileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleMilestoneFileChange}
          />

          {/* 2A: Segmented Multi-Milestone Execution — Clean Standalone Cards, High Legibility */}
          {isMultiMilestoneTask ? (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between px-0.5">
                <div>
                  <h4 className="text-base font-bold text-[var(--text-heading)] flex items-center gap-2">
                    <ListChecks className="w-4.5 h-4.5 text-[var(--primary)]" />
                    <span>Task Milestones</span>
                  </h4>
                  <p className="text-[13px] text-[var(--text-muted)] mt-0.5">
                    Tap any stage to fill its data, upload photos, or send an update.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] text-xs font-bold text-[var(--text-heading)] shrink-0">
                  {milestones.filter((m) => m.status === "COMPLETED").length}/{milestones.length} Done
                </span>
              </div>

              <div className="space-y-3">
                {milestones.map((m, mIndex) => {
                  const isCompleted = m.status === "COMPLETED";
                  const isInProgress = m.status === "IN_PROGRESS";
                  const isUpdating = updatingMilestoneId === m.id;
                  const isExpanded = expandedMilestoneId === m.id;
                  const stageInputs = inputsByMilestone[m.id] || [];
                  const stageSlots = slotsByMilestone[m.id] || [];
                  const mPhotos = milestoneMedia[m.id] || [];

                  const filledInputsCount = stageInputs.filter((inp, idx) => {
                    const fk = inp.field || inp.key || `input_${idx}`;
                    return Boolean((structuredInputValues[fk] || "").trim());
                  }).length;
                  const stageSlotPhotosCount = stageSlots.filter(
                    (s) => Boolean(capturedPhotos[s.key]?.url)
                  ).length;
                  const totalStagePhotos = stageSlotPhotosCount + mPhotos.length;

                  const totalItems = stageInputs.length + stageSlots.length;
                  const completedItems =
                    filledInputsCount + Math.min(stageSlots.length, stageSlotPhotosCount);
                  const progressPct =
                    isCompleted
                      ? 100
                      : totalItems > 0
                        ? Math.round((completedItems / totalItems) * 100)
                        : 0;

                  const cleanStageTitle = String(m.title || "").replace(/^\d+\.\s*/, "");

                  return (
                    <div
                      key={m.id}
                      className={`rounded-xl bg-[var(--bg-card)] shadow-xs transition-all overflow-hidden ${
                        isExpanded ? "ring-1 ring-[var(--primary)]/35" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMilestoneId((prev) =>
                            prev === m.id ? null : m.id
                          )
                        }
                        className="w-full text-left p-4 sm:p-5 cursor-pointer flex items-start gap-3.5 hover:bg-[var(--bg-secondary)]/40 transition-colors"
                      >
                        {/* Step Number / Check Badge */}
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 ${
                            isCompleted
                              ? "bg-emerald-500 text-white"
                              : isExpanded
                                ? "bg-[var(--primary)] text-white"
                                : "bg-[var(--bg-secondary)] text-[var(--text-heading)]"
                          }`}
                        >
                          {isCompleted ? <Check className="w-4 h-4 stroke-[3]" /> : mIndex + 1}
                        </div>

                        {/* Title, Description, Progress Meta */}
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h5 className="text-[15px] font-bold text-[var(--text-heading)] leading-snug">
                              {cleanStageTitle}
                            </h5>
                            <div className="shrink-0 flex items-center gap-2">
                              {isUpdating ? (
                                <Loader2 className="w-4 h-4 text-[var(--primary)] animate-spin" />
                              ) : isCompleted ? (
                                <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                                  Approved
                                </span>
                              ) : m.pendingApproval ? (
                                <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-blue-500/15 text-blue-600 dark:text-blue-400">
                                  In Review
                                </span>
                              ) : isInProgress ? (
                                <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-orange-500/15 text-orange-500 dark:text-orange-400">
                                  In Progress
                                </span>
                              ) : (
                                <span className="px-2.5 py-0.5 rounded-md text-xs font-medium bg-[var(--bg-secondary)] text-[var(--text-muted)]">
                                  Pending
                                </span>
                              )}
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
                              )}
                            </div>
                          </div>

                          {m.description && (
                            <p className="text-[13px] text-[var(--text-body)]/80 leading-relaxed line-clamp-2">
                              {m.description}
                            </p>
                          )}

                          {/* Readable Progress Stats + Slim Bar */}
                          <div className="pt-1 space-y-1.5">
                            <div className="flex items-center gap-3 text-xs font-medium text-[var(--text-muted)]">
                              {stageInputs.length > 0 && (
                                <span>
                                  <strong className="text-[var(--text-heading)]">
                                    {filledInputsCount}/{stageInputs.length}
                                  </strong>{" "}
                                  fields
                                </span>
                              )}
                              {(stageSlots.length > 0 || totalStagePhotos > 0) && (
                                <span>
                                  <strong className="text-[var(--text-heading)]">
                                    {totalStagePhotos}
                                    {stageSlots.length > 0 ? `/${stageSlots.length}` : ""}
                                  </strong>{" "}
                                  photo{totalStagePhotos === 1 ? "" : "s"}
                                </span>
                              )}
                            </div>
                            {totalItems > 0 && (
                              <div className="h-1 w-full rounded-full bg-[var(--bg-secondary)] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                                  style={{ width: `${progressPct}%` }}
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-4 sm:px-5 pb-5 pt-4 border-t border-[var(--border-color)]/60 space-y-5">
                          {/* Segmented Stage Inputs */}
                          {stageInputs.length > 0 && (
                            <div className="space-y-3.5">
                              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                                Stage Information ({filledInputsCount}/{stageInputs.length})
                              </span>
                              {stageInputs.map((inp, idx) => {
                                const fieldKey = inp.field || inp.key || `input_${idx}`;
                                const cleanLabel = String(inp.label || "").replace(/^\d+\.\s*/, "");
                                return (
                                  <div key={`${fieldKey}-${idx}`}>
                                    <label className="block text-[13px] font-semibold text-[var(--text-heading)] mb-1.5">
                                      {cleanLabel}
                                    </label>
                                    {inp.type === "textarea" ? (
                                      <textarea
                                        rows={3}
                                        value={structuredInputValues[fieldKey] || ""}
                                        onChange={(e) => {
                                          const next = {
                                            ...structuredInputValues,
                                            [fieldKey]: e.target.value,
                                          };
                                          setStructuredInputValues(next);
                                          persistDraftToStorage({ structuredInputValues: next });
                                        }}
                                        placeholder={inp.placeholder || `Enter ${cleanLabel.toLowerCase()}...`}
                                        className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg px-3.5 py-2.5 text-sm text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)]"
                                      />
                                    ) : inp.type === "select" && Array.isArray(inp.options) ? (
                                      <ResponsiveSelect
                                        value={structuredInputValues[fieldKey] || ""}
                                        onChange={(val) => {
                                          const next = {
                                            ...structuredInputValues,
                                            [fieldKey]: val,
                                          };
                                          setStructuredInputValues(next);
                                          persistDraftToStorage({ structuredInputValues: next });
                                        }}
                                        modalTitle={cleanLabel}
                                        placeholder={`Select ${cleanLabel}...`}
                                        options={inp.options.map((opt: string) => ({
                                          value: opt,
                                          label: opt,
                                        }))}
                                      />
                                    ) : (
                                      <input
                                        type={inp.type === "number" ? "number" : "text"}
                                        value={structuredInputValues[fieldKey] || ""}
                                        onChange={(e) => {
                                          const next = {
                                            ...structuredInputValues,
                                            [fieldKey]: e.target.value,
                                          };
                                          setStructuredInputValues(next);
                                          persistDraftToStorage({ structuredInputValues: next });
                                        }}
                                        placeholder={inp.placeholder || `Enter ${cleanLabel.toLowerCase()}...`}
                                        className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg px-3.5 py-2.5 text-sm text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)]"
                                      />
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Segmented Stage Photos */}
                          <div className="space-y-2.5">
                            <span className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                              Stage Photos
                            </span>
                            {stageSlots.length > 0 && (
                              <div className="grid grid-cols-2 gap-2.5">
                                {stageSlots.map(({ key, label, required }) => {
                                  const photo = capturedPhotos[key];
                                  const isSlotUploading = uploadingSlot === key;
                                  return (
                                    <div
                                      key={key}
                                      onClick={() => handleTriggerPhotoPicker(key)}
                                      className={`relative rounded-lg border h-28 flex flex-col items-center justify-center overflow-hidden cursor-pointer group transition-all ${
                                        photo
                                          ? "border-[var(--primary)]/50 bg-[var(--bg-secondary)]"
                                          : "border-dashed border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--primary)]"
                                      }`}
                                    >
                                      {isSlotUploading ? (
                                        <Loader2 className="w-5 h-5 text-[var(--primary)] animate-spin" />
                                      ) : photo ? (
                                        <>
                                          <img
                                            src={resolveDisplayMediaUrl(photo.previewUrl || photo.url)}
                                            alt={label}
                                            className="w-full h-full object-cover"
                                          />
                                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent flex flex-col justify-between p-2">
                                            <div className="flex justify-end">
                                              <button
                                                type="button"
                                                onClick={(e) => handleRemovePhoto(key, e)}
                                                aria-label={`Remove ${label}`}
                                                className="w-6 h-6 rounded-md bg-black/75 text-white flex items-center justify-center cursor-pointer"
                                              >
                                                <X className="w-3.5 h-3.5" />
                                              </button>
                                            </div>
                                            <span className="text-white text-xs font-semibold truncate">
                                              {label}
                                            </span>
                                          </div>
                                        </>
                                      ) : (
                                        <div className="flex flex-col items-center gap-1.5 p-2.5 text-center">
                                          <Camera className="w-5 h-5 text-[var(--text-muted)] group-hover:text-[var(--primary)]" />
                                          <span className="text-xs font-semibold text-[var(--text-heading)] line-clamp-1">
                                            {label}
                                          </span>
                                          <span className="text-[11px] text-[var(--text-muted)]">
                                            {required ? "Required" : "Optional"}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* Extra / Ad-hoc Milestone Photos */}
                            <div className="flex items-center gap-2 flex-wrap pt-1">
                              {mPhotos.map((url, idx) => (
                                <div
                                  key={idx}
                                  className="relative w-16 h-14 rounded-lg overflow-hidden border border-[var(--border-color)]"
                                >
                                  <img
                                    src={resolveDisplayMediaUrl(url)}
                                    alt="Stage attachment"
                                    className="w-full h-full object-cover"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setMilestoneMedia((prev) => ({
                                        ...prev,
                                        [m.id]: (prev[m.id] || []).filter((_, i) => i !== idx),
                                      }))
                                    }
                                    className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() => handleTriggerMilestonePhoto(m.id)}
                                disabled={uploadingMilestoneId === m.id}
                                className="h-14 px-3.5 rounded-lg border border-dashed border-[var(--border-color)] hover:border-[var(--primary)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--primary)] flex items-center gap-1.5 cursor-pointer"
                              >
                                {uploadingMilestoneId === m.id ? (
                                  <Loader2 className="w-4 h-4 animate-spin text-[var(--primary)]" />
                                ) : (
                                  <Plus className="w-4 h-4" />
                                )}
                                <span>Add Photo</span>
                              </button>
                            </div>
                          </div>

                          {/* Note or Question to Operations */}
                          <div>
                            <label className="block text-[13px] font-semibold text-[var(--text-heading)] mb-1.5">
                              Note / Question (Optional)
                            </label>
                            <input
                              type="text"
                              value={milestoneNotes[m.id] || ""}
                              onChange={(e) =>
                                setMilestoneNotes((prev) => ({
                                  ...prev,
                                  [m.id]: e.target.value,
                                }))
                              }
                              placeholder="Add a note, update, or question for Operations..."
                              className="w-full rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] px-3.5 py-2.5 text-sm text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)]"
                            />
                          </div>

                          {/* Stage Submission Buttons */}
                          <div className="grid grid-cols-2 gap-2.5 pt-1">
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => handleMilestoneAction(m, "REPORT")}
                              className="py-3 px-4 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--border-color)]/50 text-[13px] font-semibold text-[var(--text-heading)] cursor-pointer transition-colors"
                            >
                              Send Update
                            </button>
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => handleMilestoneAction(m, "SUBMISSION")}
                              className="py-3 px-4 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-[13px] font-bold cursor-pointer transition-colors"
                            >
                              Submit Milestone
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* 2B: Single-Phase Evidence Capture Grid (Only for tasks without milestones) */
            <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-[var(--text-heading)] flex items-center gap-2">
                    <Camera className="w-4 h-4 text-[var(--primary)]" />
                    <span>Required Photos &amp; Evidence</span>
                  </h4>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Attached directly to the client inspection report &amp; QA dossier
                  </p>
                </div>
                <span className="text-xs font-semibold text-[var(--text-heading)]">
                  {Object.keys(capturedPhotos).length}/{allEvidenceSlots.length} captured
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {allEvidenceSlots.map(({ key, label, required }) => {
                  const photo = capturedPhotos[key];
                  const isSlotUploading = uploadingSlot === key;
                  return (
                    <div
                      key={key}
                      onClick={() => handleTriggerPhotoPicker(key)}
                      className={`relative rounded-xl border h-28 flex flex-col items-center justify-center overflow-hidden cursor-pointer group transition-all ${photo
                          ? "border-[var(--primary)]/50 bg-[var(--bg-secondary)]"
                          : "border-dashed border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--primary)]"
                        }`}
                    >
                      {isSlotUploading ? (
                        <div className="flex flex-col items-center gap-1.5 p-3 text-center">
                          <Loader2 className="w-5 h-5 text-[var(--primary)] animate-spin" />
                          <span className="text-[11px] font-semibold text-[var(--text-heading)]">
                            Uploading...
                          </span>
                        </div>
                      ) : photo ? (
                        <>
                          <img
                            src={resolveDisplayMediaUrl(photo.previewUrl || photo.url)}
                            alt={label}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex flex-col justify-between p-2">
                            <div className="flex items-center justify-between gap-1">
                              <span className="bg-emerald-600 text-white text-[9.5px] font-bold px-2 py-0.5 rounded-md">
                                Uploaded
                              </span>
                              <button
                                type="button"
                                onClick={(e) => handleRemovePhoto(key, e)}
                                aria-label={`Remove ${label}`}
                                className="w-5 h-5 rounded-md bg-black/70 hover:bg-black/90 text-white flex items-center justify-center cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                            <span className="text-white text-[11px] font-semibold truncate">
                              {label}
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-col items-center gap-1 p-3 text-center">
                          <Camera className="w-4.5 h-4.5 text-[var(--text-muted)] group-hover:text-[var(--primary)] transition-colors" />
                          <span className="text-xs font-semibold text-[var(--text-heading)] line-clamp-1">
                            {label}
                          </span>
                          <span className="text-[10.5px] text-[var(--text-muted)]">
                            {required ? "Required" : "Optional"}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleAddExtraSlot}
                className="w-full py-2.5 rounded-sm border border-dashed border-[var(--border-color)] hover:border-[var(--primary)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--primary)] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Photo / Document Slot</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                persistDraftToStorage();
                setCurrentStep(1);
              }}
              className="bg-[var(--bg-card)] hover:bg-[var(--bg-secondary)] text-[var(--text-heading)] border border-[var(--border-color)] px-4 py-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
            >
              Back
            </button>
            <button
              type="button"
              onClick={handleSaveDraft}
              className="bg-[var(--bg-card)] hover:bg-[var(--bg-secondary)] text-[var(--text-heading)] border border-[var(--border-color)] px-4 py-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
            >
              Save Draft
            </button>
            <button
              type="button"
              onClick={() => {
                persistDraftToStorage();
                setCurrentStep(3);
              }}
              className="flex-1 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-bold text-xs sm:text-sm py-3 rounded-lg transition-colors shadow-xs text-center cursor-pointer"
            >
              Continue to Review
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: STRUCTURED REVIEW & FINALIZE REPORT */}
      {currentStep === 3 && (
        <div className="space-y-4">
          <div className="bg-[var(--bg-card)] rounded-xl p-4 sm:p-5 shadow-xs space-y-5">
            <h4 className="text-base font-bold text-[var(--text-heading)] flex items-center gap-2">
              <FileCheck className="w-4.5 h-4.5 text-[var(--primary)]" />
              <span>Review &amp; Submit Report</span>
            </h4>

            {/* Live Task Summary Box */}
            <div className="bg-[var(--bg-secondary)]/80 rounded-xl p-4 space-y-2.5 text-[13px]">
              <div className="flex justify-between gap-3 text-[var(--text-muted)]">
                <span>Location</span>
                <span className="text-[var(--text-heading)] font-semibold truncate max-w-[240px]">
                  {task?.locationAddress || "Target Site Verified"}
                </span>
              </div>
              <div className="flex justify-between gap-3 text-[var(--text-muted)]">
                <span>Evidence Attached</span>
                <span className="text-[var(--primary)] font-bold">
                  {Object.keys(capturedPhotos).length +
                    Object.values(milestoneMedia).reduce((sum, arr) => sum + arr.length, 0)}{" "}
                  photos
                </span>
              </div>
              {milestones.length > 0 && (
                <div className="flex justify-between gap-3 text-[var(--text-muted)]">
                  <span>Milestones</span>
                  <span className="text-[var(--text-heading)] font-semibold">
                    {milestones.filter((m) => m.status === "COMPLETED").length}/{milestones.length} approved
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-3 text-[var(--text-muted)] pt-2 border-t border-[var(--border-color)]/60">
                <span>Payout</span>
                <span className="text-[var(--primary)] font-bold text-sm">
                  ₦{agentPayoutNgn.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Captured Media Preview Strip (Combines Slot Photos + Extra Milestone Photos) */}
            {(() => {
              const combinedPhotos: Array<{ key: string; url: string; label: string }> = [];
              const seen = new Set<string>();
              Object.entries(capturedPhotos).forEach(([slotKey, photo]) => {
                const src = photo.previewUrl || photo.url;
                if (src && !seen.has(src)) {
                  seen.add(src);
                  const slotLabel =
                    allEvidenceSlots.find((s) => s.key === slotKey)?.label || slotKey;
                  combinedPhotos.push({ key: `slot-${slotKey}`, url: src, label: slotLabel });
                }
              });
              milestones.forEach((m) => {
                (milestoneMedia[m.id] || []).forEach((url, idx) => {
                  if (url && !seen.has(url)) {
                    seen.add(url);
                    combinedPhotos.push({
                      key: `ms-${m.id}-${idx}`,
                      url,
                      label: `${m.title}`,
                    });
                  }
                });
              });

              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[var(--text-heading)]">
                      Captured Evidence ({combinedPhotos.length})
                    </label>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      className="text-xs font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                    >
                      Edit / Add Photos
                    </button>
                  </div>
                  {combinedPhotos.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-sm p-3">
                      No evidence photos captured yet. Click &ldquo;Edit / Add Photos&rdquo; to attach site photos.
                    </p>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {combinedPhotos.map((item) => (
                        <div
                          key={item.key}
                          className="relative rounded-sm overflow-hidden border border-[var(--border-color)] aspect-square bg-[var(--bg-secondary)]"
                        >
                          <img
                            src={resolveDisplayMediaUrl(item.url)}
                            alt={item.label}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-black/70 px-1.5 py-1">
                            <span className="block text-[10px] font-medium text-white truncate">
                              {item.label}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* For Multi-Milestone Tasks: Compiled Stage Data Review (No duplicate form!) */}
            {isMultiMilestoneTask && (
              <div className="space-y-2 pt-1">
                <label className="block text-xs font-semibold text-[var(--text-heading)]">
                  Compiled Milestone Data
                </label>
                <div className="space-y-2">
                  {milestones.map((m) => {
                    const stageInputs = inputsByMilestone[m.id] || [];
                    const filledEntries = stageInputs
                      .map((inp, idx) => {
                        const fk = inp.field || inp.key || `input_${idx}`;
                        return {
                          label: String(inp.label || "").replace(/^\d+\.\s*/, ""),
                          value: (structuredInputValues[fk] || "").trim(),
                        };
                      })
                      .filter((e) => e.value.length > 0);

                    return (
                      <div
                        key={m.id}
                        className="p-3.5 rounded-lg bg-[var(--bg-secondary)]/80 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-bold text-[var(--text-heading)] truncate">
                            {m.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedMilestoneId(m.id);
                              setCurrentStep(2);
                            }}
                            className="text-xs font-semibold text-[var(--primary)] hover:underline shrink-0 cursor-pointer"
                          >
                            Edit ({filledEntries.length}/{stageInputs.length})
                          </button>
                        </div>
                        {filledEntries.length === 0 ? (
                          <p className="text-[13px] text-[var(--text-muted)]">
                            No fields filled for this stage yet.
                          </p>
                        ) : (
                          <div className="space-y-1.5 pt-1">
                            {filledEntries.map((entry, idx) => (
                              <div key={idx} className="text-[13px] flex justify-between gap-3">
                                <span className="text-[var(--text-muted)] shrink-0">{entry.label}:</span>
                                <span className="text-[var(--text-heading)] font-medium text-right line-clamp-1">
                                  {entry.value}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Inspection Verdict */}
            <div>
              <label className="block text-xs font-semibold text-[var(--text-heading)] mb-1.5">
                Inspection Verdict
              </label>
              <ResponsiveSelect
                value={verificationVerdict}
                onChange={(val) => {
                  setVerificationVerdict(val);
                  persistDraftToStorage({ verificationVerdict: val });
                }}
                modalTitle="Select Inspection Verdict"
                options={[
                  { value: "Verified & Satisfactory", label: "Verified & Satisfactory (Low Risk)" },
                  {
                    value: "Verified with Minor Observations",
                    label: "Verified with Minor Observations (Moderate)",
                  },
                  {
                    value: "Discrepancy / Encroachment Observed",
                    label: "Discrepancy / Encroachment Observed (High Risk)",
                  },
                  {
                    value: "Incomplete Access — Follow-up Needed",
                    label: "Incomplete Access — Follow-up Needed",
                  },
                ]}
              />
            </div>

            {/* Dynamic Blueprint Deliverables Checklist */}
            {Array.isArray(task?.executionBlueprint?.deliverablesChecklist) &&
              task.executionBlueprint.deliverablesChecklist.length > 0 && (
                <div className="space-y-2 pt-1">
                  <label className="block text-xs font-semibold text-[var(--text-heading)]">
                    Deliverables Checklist
                  </label>
                  <div className="space-y-1.5">
                    {task.executionBlueprint.deliverablesChecklist.map(
                      (item: string, idx: number) => (
                        <label
                          key={idx}
                          className="flex items-start gap-2.5 p-3 rounded-lg bg-[var(--bg-secondary)]/80 text-[13px] text-[var(--text-heading)] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(checkedDeliverables[idx])}
                            onChange={(e) => {
                              const next = {
                                ...checkedDeliverables,
                                [idx]: e.target.checked,
                              };
                              setCheckedDeliverables(next);
                              persistDraftToStorage({ checkedDeliverables: next });
                            }}
                            className="mt-0.5 w-4 h-4 accent-[var(--primary)] rounded cursor-pointer"
                          />
                          <span>{item}</span>
                        </label>
                      )
                    )}
                  </div>
                </div>
              )}

            {/* Dynamic Blueprint Structured Inputs (Only rendered here for single-phase non-milestone tasks) */}
            {!isMultiMilestoneTask &&
              Array.isArray(task?.executionBlueprint?.expectedAgentInputs) &&
              task.executionBlueprint.expectedAgentInputs.length > 0 && (
                <div className="space-y-3 pt-1">
                  <label className="block text-xs font-semibold text-[var(--text-heading)]">
                    Field Report Details
                  </label>
                  {task.executionBlueprint.expectedAgentInputs
                    .filter((inp: any) => inp.type !== "media")
                    .map((inp: any, idx: number) => {
                      const fieldKey = inp.field || inp.key || `input_${idx}`;
                      return (
                        <div key={`${fieldKey}-${idx}`}>
                          <label className="block text-xs font-medium text-[var(--text-heading)] mb-1">
                            {inp.label}
                          </label>
                          {inp.type === "textarea" ? (
                            <textarea
                              rows={3}
                              value={structuredInputValues[fieldKey] || ""}
                              onChange={(e) => {
                                const next = {
                                  ...structuredInputValues,
                                  [fieldKey]: e.target.value,
                                };
                                setStructuredInputValues(next);
                                persistDraftToStorage({ structuredInputValues: next });
                              }}
                              placeholder={inp.placeholder || `Enter ${inp.label.toLowerCase()}...`}
                              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-sm p-3 text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                            />
                          ) : inp.type === "select" && Array.isArray(inp.options) ? (
                            <ResponsiveSelect
                              value={structuredInputValues[fieldKey] || ""}
                              onChange={(val) => {
                                const next = {
                                  ...structuredInputValues,
                                  [fieldKey]: val,
                                };
                                setStructuredInputValues(next);
                                persistDraftToStorage({ structuredInputValues: next });
                              }}
                              modalTitle={inp.label}
                              placeholder={`Select ${inp.label}...`}
                              options={inp.options.map((opt: string) => ({
                                value: opt,
                                label: opt,
                              }))}
                            />
                          ) : (
                            <input
                              type={inp.type === "number" ? "number" : "text"}
                              value={structuredInputValues[fieldKey] || ""}
                              onChange={(e) => {
                                const next = {
                                  ...structuredInputValues,
                                  [fieldKey]: e.target.value,
                                };
                                setStructuredInputValues(next);
                                persistDraftToStorage({ structuredInputValues: next });
                              }}
                              placeholder={inp.placeholder || `Enter ${inp.label.toLowerCase()}...`}
                              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-sm px-3 py-2.5 text-xs text-[var(--text-heading)] focus:outline-none focus:border-[var(--primary)]"
                            />
                          )}
                        </div>
                      );
                    })}
                </div>
              )}

            {/* Closing Summary Note */}
            <div>
              <label className="block text-xs font-semibold text-[var(--text-heading)] mb-1.5">
                {isMultiMilestoneTask ? "Final Closing Note (Optional)" : "Summary & Field Observations"}
              </label>
              <textarea
                value={agentNotes}
                onChange={(e) => {
                  setAgentNotes(e.target.value);
                  persistDraftToStorage({ agentNotes: e.target.value });
                }}
                placeholder="Summarize your site findings, boundary status, or notes for QA..."
                rows={3}
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-3 text-xs text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                persistDraftToStorage();
                setCurrentStep(2);
              }}
              className="bg-[var(--bg-card)] hover:bg-[var(--bg-secondary)] text-[var(--text-heading)] border border-[var(--border-color)] px-4 py-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
            >
              Back
            </button>
            <button
              type="button"
              onClick={handleSaveDraft}
              className="bg-[var(--bg-card)] hover:bg-[var(--bg-secondary)] text-[var(--text-heading)] border border-[var(--border-color)] px-4 py-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={isSubmittingReport}
              onClick={handleSubmitFinalReport}
              className="flex-1 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-bold text-xs sm:text-sm py-3 rounded-lg transition-colors shadow-xs text-center cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {isSubmittingReport ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Submitting...</span>
                </>
              ) : (
                <span>Submit Final Report</span>
              )}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: SUBMISSION COMPLETE */}
      {currentStep === 4 && (
        <div className="bg-[var(--bg-card)] border border-[var(--border-color)]/70 rounded-[24px] p-6 text-center space-y-4 shadow-[0_0_10px_rgba(0,0,0,0.03)] animate-in fade-in zoom-in-95">
          <div className="w-16 h-16 rounded-full bg-[var(--primary)] flex items-center justify-center text-white mx-auto shadow-xl shadow-[var(--primary)]/20">
            <Check className="w-8 h-8 stroke-[3]" />
          </div>

          <div>
            <h3 className="text-xl font-bold text-[var(--text-heading)]">Report Submitted!</h3>
            <p className="text-xs text-[var(--text-muted)] mt-2 leading-relaxed">
              Your field verification for{" "}
              <span className="font-semibold text-[var(--text-heading)]">
                {task?.title || "Field Task"}
              </span>{" "}
              has been submitted to <span className="font-semibold text-[var(--text-heading)]">{clientDisplayName}</span>.
            </p>
          </div>

          <div className="bg-[var(--bg-secondary)] dark:bg-[var(--bg-body)] border border-[var(--border-color)] rounded-2xl p-4 text-xs space-y-2">
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Payout Status</span>
              <span className="text-[var(--primary)] font-bold">Credited to Pending Clearance</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Amount</span>
              <span className="text-[var(--text-heading)] font-extrabold text-sm">
                ₦{agentPayoutNgn.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            <Link
              href="/agent/dashboard"
              className="block w-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-bold text-sm py-3.5 rounded-2xl transition-colors shadow-sm"
            >
              Return to Dashboard
            </Link>
            <Link
              href="/agent/queue"
              className="block w-full bg-[var(--bg-secondary)] dark:bg-[var(--bg-body)] hover:bg-[var(--border-color)]/40 text-[var(--text-heading)] border border-[var(--border-color)] font-semibold text-xs py-2.5 rounded-2xl transition-colors"
            >
              Find More Tasks in Queue
            </Link>
          </div>
        </div>
      )}

      {/* Live Task Chat Modal (Matches Agreed Chat Design & User Chat Bubbles) */}
      {showMessageModal && (
        <div
          className="fixed inset-0 z-[80] bg-black/70 dark:bg-black/85 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowMessageModal(false)}
        >
          <div
            className="bg-[var(--bg-body)] border-t sm:border border-[var(--border-color)] rounded-t-[28px] sm:rounded-[28px] max-w-md w-full h-[88vh] sm:h-[650px] flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Chat Header */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--border-color)]/60 bg-[var(--bg-body)] shrink-0">
              <button
                type="button"
                onClick={() => setShowMessageModal(false)}
                className="p-1.5 -ml-1 rounded-full text-[var(--text-heading)] hover:bg-[var(--bg-card)] transition-colors cursor-pointer"
                aria-label="Back"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <div className="w-10 h-10 rounded-full bg-zinc-200 dark:bg-zinc-800 text-[var(--text-heading)] font-bold text-[13.5px] flex items-center justify-center shrink-0">
                {getInitials(clientDisplayName)}
              </div>

              <div className="min-w-0 flex-1">
                <h4 className="text-[15px] font-bold text-[var(--text-heading)] leading-tight truncate">
                  {clientDisplayName}
                </h4>
                <p className="text-[12px] text-[var(--text-muted)] truncate mt-0.5">
                  {isPropertyOversiteTask
                    ? `Oversite Desk · ${task?.title || "Property Brief"}`
                    : `Moderator & Client · ${task?.title || "Task Review"}`}
                </p>
              </div>
            </div>

            {/* Messages Timeline */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
              {chatMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
                  <div className="w-16 h-16 rounded-full bg-[#102a18] text-[#22c55e] flex items-center justify-center mb-4 shadow-inner">
                    <MessageSquare className="w-7 h-7 stroke-[2]" />
                  </div>
                  <h3 className="text-[15.5px] font-bold text-[var(--text-heading)]">
                    Moderator &amp; Task Chat
                  </h3>
                  <p className="text-[12.5px] text-[var(--text-muted)] mt-1.5 max-w-[270px] leading-relaxed">
                    Direct end-to-end communication with OverSite operations moderators and assigned clients.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex justify-center my-1">
                    <span className="px-3.5 py-1 rounded-full text-[11px] font-medium bg-zinc-200/80 dark:bg-zinc-800 text-[var(--text-muted)]">
                      Today
                    </span>
                  </div>

                  {chatMessages.map((msg) => {
                    const isMe = msg.senderId === currentUserId || msg.senderId === "agent-tunde-coker";
                    const formattedTime = new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    });

                    // Milestone Event Update Card
                    if (msg.messageType === "MILESTONE_UPDATE" && msg.parsedMilestone) {
                      return (
                        <div
                          key={msg.id}
                          className="my-2 rounded-[20px] border border-[#22c55e]/45 bg-[#f4faf6] dark:bg-[#111913] p-4 space-y-2 shadow-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase text-[var(--primary)]">
                              <ListChecks className="w-4 h-4 shrink-0" />
                              <span>MILESTONE EVENT UPDATE</span>
                            </div>
                            <span className="px-2.5 py-0.5 rounded-full bg-[var(--primary)]/15 text-[var(--primary)] text-[11px] font-semibold">
                              {msg.parsedMilestone.status || "Completed"}
                            </span>
                          </div>

                          <h4 className="text-[14.5px] font-bold text-[var(--text-heading)] leading-snug">
                            {msg.parsedMilestone.milestoneTitle}
                          </h4>

                          {msg.parsedMilestone.stageDetails && (
                            <p className="text-[12px] text-[var(--text-muted)] leading-relaxed">
                              {msg.parsedMilestone.stageDetails}
                            </p>
                          )}

                          <div className="pt-2 flex items-center justify-between text-[11.5px]">
                            <span className="text-[var(--text-muted)]">{formattedTime}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setShowMessageModal(false);
                                setCurrentStep(2);
                              }}
                              className="font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              <span>View Milestone Details</span>
                              <span>→</span>
                            </button>
                          </div>
                        </div>
                      );
                    }

                    // Outgoing Agent Message Bubble (Bright Green with crisp dark text)
                    if (isMe) {
                      return (
                        <div key={msg.id} className="flex flex-col items-end">
                          <div className="max-w-[85%] rounded-[20px] rounded-br-[4px] bg-[#29c452] text-[#052e16] px-4 py-3 shadow-xs">
                            <p className="text-[13.5px] font-medium leading-relaxed break-words">
                              {msg.message}
                            </p>
                            <span className="block text-[10.5px] text-[#052e16]/75 font-medium mt-1.5">
                              {formattedTime}
                            </span>
                          </div>
                        </div>
                      );
                    }

                    // Incoming Client / Moderator Message Bubble (Dark / Soft Neutral)
                    return (
                      <div key={msg.id} className="flex flex-col items-start">
                        <div className="max-w-[85%] rounded-[20px] rounded-bl-[4px] bg-[#F4F6F4] dark:bg-[#121612] border border-[var(--border-color)]/40 text-[var(--text-heading)] px-4 py-3 shadow-xs">
                          <p className="text-[13.5px] leading-relaxed break-words">
                            {msg.message}
                          </p>
                          <span className="block text-[10.5px] text-[var(--text-muted)] mt-1.5">
                            {formattedTime}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>

            {/* Bottom Sticky Input Bar */}
            <div className="p-3.5 border-t border-[var(--border-color)]/50 bg-[var(--bg-body)] shrink-0">
              <div className="flex items-center gap-2.5">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSendMessage()}
                  placeholder="Type a message..."
                  className="flex-1 bg-[#F4F6F4] dark:bg-[#121612] border border-[var(--border-color)]/60 rounded-full px-5 py-3 text-[13.5px] text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)] transition-colors"
                />
                <button
                  type="button"
                  disabled={!chatInput.trim() || isSendingChat}
                  onClick={handleSendMessage}
                  className={`w-11 h-11 rounded-full flex items-center justify-center cursor-pointer shrink-0 transition-all ${chatInput.trim()
                      ? "bg-[#29c452] hover:bg-[#22a845] text-[#052e16] shadow-sm"
                      : "bg-zinc-200 dark:bg-[#222823] text-[var(--text-muted)] disabled:opacity-60"
                    }`}
                  aria-label="Send message"
                >
                  <Send className="w-4.5 h-4.5 -ml-0.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
