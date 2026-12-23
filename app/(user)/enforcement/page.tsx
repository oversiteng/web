"use client";

import React, { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  FileText,
  PhoneCall,
  RotateCcw,
  ShieldAlert,
  Upload,
  User,
  X,
  XCircle,
  AlertTriangle,
} from "lucide-react";

const AGENCY_OPTIONS = [
  "Nigeria Police Force (NPF)",
  "Economic and Financial Crimes Commission (EFCC)",
  "Independent Corrupt Practices Commission (ICPC)",
  "Nigeria Security and Civil Defence Corps (NSCDC)",
  "Department of State Services (DSS)",
  "Federal Road Safety Corps (FRSC)",
  "National Drug Law Enforcement Agency (NDLEA)",
  "Nigeria Immigration Service (NIS)",
  "Federal / State Fire Service",
  "Other Agency",
];

const MATTER_TYPES = [
  "Burglary",
  "Fraud / Scam",
  "Property Encroachment / Land Grabbing",
  "Breach of Trust / Contract Fraud",
  "Assault / Threat to Life",
  "Theft",
  "Extortion / Harassment",
  "Vandalism / Property Destruction",
  "Other Civil / Criminal Incident",
];

export default function LawEnforcementPage() {
  const router = useRouter();

  // Safety check
  const [immediateDanger, setImmediateDanger] = useState(false);

  // 1. Agency Selection
  const [agency, setAgency] = useState("Nigeria Police Force (NPF)");

  // 2. Matter Type / Case Category
  const [incidentType, setIncidentType] = useState("Burglary");

  // 3. Incident Report
  const [description, setDescription] = useState("");
  const [incidentDate, setIncidentDate] = useState("");
  const [incidentDateDisplay, setIncidentDateDisplay] = useState("");
  const [isOngoing, setIsOngoing] = useState(false);
  const [isSuspectAccordionOpen, setIsSuspectAccordionOpen] = useState(false);
  const [suspectName, setSuspectName] = useState("");
  const [suspectContact, setSuspectContact] = useState("");

  // 4. Evidence Upload
  const [hasEvidence, setHasEvidence] = useState(false);
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);

  // 5. Privacy & Urgency Settings
  const [shieldIdentity, setShieldIdentity] = useState(false);
  const [emergencyEngagement, setEmergencyEngagement] = useState(false);

  // 6. User Identity Verification
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [cityCountry, setCityCountry] = useState("");
  const [idFile, setIdFile] = useState<File | null>(null);

  // 7. Prior Authority Reports
  const [hasReported, setHasReported] = useState(false);
  const [existingReportRef, setExistingReportRef] = useState("");

  // 8. Consent & Power of Attorney
  const [consentGranted, setConsentGranted] = useState(false);
  const [digitalSignature, setDigitalSignature] = useState("");
  const [consentDate, setConsentDate] = useState("");

  // Drawers
  const [isAgencyDrawerOpen, setIsAgencyDrawerOpen] = useState(false);
  const [isIncidentDrawerOpen, setIsIncidentDrawerOpen] = useState(false);

  const evidenceInputRef = useRef<HTMLInputElement>(null);
  const idInputRef = useRef<HTMLInputElement>(null);
  const datetimeInputRef = useRef<HTMLInputElement>(null);
  const consentDateInputRef = useRef<HTMLInputElement>(null);

  const formatDateTimeDisplay = (val: string) => {
    try {
      const d = new Date(val);
      if (isNaN(d.getTime())) return val;
      const pad = (n: number) => String(n).padStart(2, "0");
      const day = pad(d.getDate());
      const month = pad(d.getMonth() + 1);
      const year = d.getFullYear();
      let hours = d.getHours();
      const minutes = pad(d.getMinutes());
      const ampm = hours >= 12 ? "PM" : "AM";
      hours = hours % 12 || 12;
      return `${day}/${month}/${year}, ${hours}:${minutes} ${ampm}`;
    } catch {
      return val;
    }
  };

  const getIsoDate = (dmy: string) => {
    const parts = dmy.split("/");
    if (parts.length === 3) {
      return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    return "";
  };

  const handleConsentDateChange = (val: string) => {
    if (!val) return;
    const parts = val.split("-");
    if (parts.length === 3) {
      const [year, month, day] = parts;
      setConsentDate(`${day}/${month}/${year}`);
    }
  };

  // Initialize dates, restore draft, and prefill authenticated user contact details
  useEffect(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const isoLocal = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
    setIncidentDate(isoLocal);
    setIncidentDateDisplay(formatDateTimeDisplay(isoLocal));
    setConsentDate(`${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`);

    try {
      const stored = sessionStorage.getItem("oversite_enforcement_draft");
      if (stored) {
        const draft = JSON.parse(stored);
        if (draft.agency) setAgency(draft.agency);
        if (draft.incidentType) setIncidentType(draft.incidentType);
        if (draft.description) setDescription(draft.description);
        if (draft.firstNoticedDate) {
          setIncidentDate(draft.firstNoticedDate);
          setIncidentDateDisplay(draft.firstNoticedDisplay || formatDateTimeDisplay(draft.firstNoticedDate));
        }
        if (draft.isOngoing !== undefined) setIsOngoing(draft.isOngoing);
        if (draft.suspectName) setSuspectName(draft.suspectName);
        if (draft.suspectContact) setSuspectContact(draft.suspectContact);
        if (draft.hasEvidence !== undefined) setHasEvidence(draft.hasEvidence);
        if (draft.shieldIdentity !== undefined) setShieldIdentity(draft.shieldIdentity);
        if (draft.emergencyEngagement !== undefined) setEmergencyEngagement(draft.emergencyEngagement);
        if (draft.fullName) setFullName(draft.fullName);
        if (draft.phone) setPhone(draft.phone);
        if (draft.email) setEmail(draft.email);
        if (draft.cityCountry) setCityCountry(draft.cityCountry);
        if (draft.hasReported !== undefined) setHasReported(draft.hasReported);
        if (draft.existingReportRef) setExistingReportRef(draft.existingReportRef);
        if (draft.consentGranted !== undefined) setConsentGranted(draft.consentGranted);
        if (draft.digitalSignature) setDigitalSignature(draft.digitalSignature);
        if (draft.consentDate) setConsentDate(draft.consentDate);
      }
    } catch (e) {
      console.error("Failed to restore enforcement draft:", e);
    }

    // Prefill from logged-in account where empty
    const token = typeof window !== "undefined" ? localStorage.getItem("oversite_token") : null;
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;

    fetch("/api/v1/auth/me", { headers })
      .then((r) => r.json())
      .then((json) => {
        const user = json?.data || json?.user;
        if (!user) return;
        const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.name || "";
        if (name) setFullName((prev) => prev || name);
        if (user.phone || user.phoneNumber) setPhone((prev) => prev || user.phone || user.phoneNumber);
        if (user.email) setEmail((prev) => prev || user.email);
      })
      .catch(() => null);
  }, []);

  const handleFileChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (f: File | null) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      alert("File size exceeds 5MB limit.");
      return;
    }
    setter(file);
  };

  const serviceFee = 15000;
  const emergencyFee = emergencyEngagement ? 50000 : 0;
  const totalFee = serviceFee + emergencyFee;
  const creditsRequired = Math.max(20, Math.round(totalFee / 500));

  const canProceed =
    !immediateDanger &&
    description.trim().length >= 5 &&
    fullName.trim().length >= 2 &&
    phone.trim().length >= 7 &&
    email.trim().includes("@") &&
    cityCountry.trim().length >= 2 &&
    consentGranted &&
    digitalSignature.trim().length >= 2;

  const handleReview = () => {
    if (!canProceed) return;

    const draft = {
      agency,
      incidentType,
      description: description.trim(),
      firstNoticedDate: incidentDate,
      firstNoticedDisplay: incidentDateDisplay,
      occurredSameTime: true,
      incidentOccurredDate: incidentDate,
      incidentOccurredDisplay: incidentDateDisplay,
      isOngoing,
      suspectName: suspectName.trim(),
      suspectContact: suspectContact.trim(),
      hasEvidence,
      evidenceFileName: evidenceFile?.name || null,
      shieldIdentity,
      emergencyEngagement,
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email.trim(),
      cityCountry: cityCountry.trim(),
      fileName: idFile?.name || null,
      hasReported,
      existingReportRef: existingReportRef.trim(),
      consentGranted,
      digitalSignature: digitalSignature.trim(),
      consentDate,
      serviceFee,
      emergencyFee,
      totalFee,
    };

    try {
      sessionStorage.setItem("oversite_enforcement_draft", JSON.stringify(draft));
    } catch (e) {
      console.error("Failed to save draft:", e);
    }

    const query = new URLSearchParams();
    query.set("type", incidentType);
    if (emergencyEngagement) query.set("emergency", "true");
    if (shieldIdentity) query.set("shield", "true");

    router.push(`/enforcement/review?${query.toString()}`);
  };

  return (
    <div className="bg-[var(--bg-body)] min-h-[calc(100dvh-150px)] md:min-h-[calc(100vh-80px)] text-[var(--text-heading)] transition-colors duration-150">
      <div className="max-w-xl mx-auto min-h-[calc(100dvh-150px)] md:min-h-[calc(100vh-80px)] flex flex-col justify-between px-4 sm:px-6 py-4">
        <div>
          {/* -- Top Header -- */}
          <div className="relative flex items-center justify-center py-3 mb-4">
            <button
              type="button"
              onClick={() => router.push("/dashboard")}
              className="absolute left-0 p-2 -ml-2 text-[var(--text-heading)] hover:opacity-75 transition-opacity cursor-pointer"
              aria-label="Back"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-[17px] sm:text-[18px] font-bold text-[var(--text-heading)] tracking-tight">
              Law Enforcement Liaison
            </h1>
          </div>

          {/* -- Immediate Danger Banner -- */}
          <div
            className={`rounded-[22px] bg-[var(--bg-card)] border p-4 sm:p-5 shadow-xs mb-5 transition-all ${
              immediateDanger
                ? "border-red-500/80 bg-red-950/20"
                : "border-[var(--border-color)]"
            }`}
          >
            <div className="flex items-start gap-2.5 mb-3.5">
              <AlertTriangle
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  immediateDanger ? "text-red-400" : "text-amber-500"
                }`}
              />
              <span className="text-[14px] sm:text-[14.5px] font-semibold text-[var(--text-heading)] leading-snug">
                Are you or anyone else in immediate danger?*
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setImmediateDanger(true)}
                className={`py-3 px-2 sm:px-3 rounded-full text-[12.5px] sm:text-[13px] font-semibold transition-all cursor-pointer text-center ${
                  immediateDanger
                    ? "bg-[#f87171] text-zinc-950 font-bold shadow-md ring-2 ring-red-400/50"
                    : "bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                }`}
              >
                YES (Immediate Danger)
              </button>

              <button
                type="button"
                onClick={() => setImmediateDanger(false)}
                className={`py-3 px-2 sm:px-3 rounded-full text-[12.5px] sm:text-[13px] font-semibold transition-all cursor-pointer text-center ${
                  !immediateDanger
                    ? "bg-[#85e19e] text-zinc-950 shadow-md font-bold"
                    : "bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                }`}
              >
                NO (Situation is stable)
              </button>
            </div>
          </div>

          {immediateDanger ? (
            <div className="rounded-[26px] bg-[#120d0d] border border-red-500/80 p-5 sm:p-6 shadow-xl mb-8 animate-in fade-in zoom-in-95 duration-200">
              <div className="flex items-center gap-2.5 text-red-500 mb-3">
                <div className="w-8 h-8 rounded-lg bg-red-500/15 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5 stroke-[2.5]" />
                </div>
                <h2 className="text-[14.5px] sm:text-[15px] font-black uppercase tracking-wider text-red-500">
                  Call Emergency Services Now
                </h2>
              </div>

              <p className="text-[13px] text-zinc-300 leading-relaxed mb-4">
                Your safety comes first. Do not fill out this form right now. Call the emergency number for your location immediately:
              </p>

              <div className="space-y-2.5">
                <a href="tel:112" className="block rounded-[18px] bg-zinc-900/90 border border-zinc-800/80 p-3.5 hover:border-red-500/50 transition-all">
                  <div className="flex items-start gap-3">
                    <PhoneCall className="w-5 h-5 text-[#f87171] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[13.5px] font-bold text-white">Nigeria (National Emergency)</div>
                      <div className="text-[13.5px] font-bold text-[#f87171]">112 / 199</div>
                      <div className="text-[11.5px] text-zinc-400 mt-0.5">Police, Rapid Response Squad, Ambulance, Fire Service</div>
                    </div>
                  </div>
                </a>
                <a href="tel:999" className="block rounded-[18px] bg-zinc-900/90 border border-zinc-800/80 p-3.5 hover:border-red-500/50 transition-all">
                  <div className="flex items-start gap-3">
                    <PhoneCall className="w-5 h-5 text-[#f87171] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[13.5px] font-bold text-white">United Kingdom (Diaspora)</div>
                      <div className="text-[13.5px] font-bold text-[#f87171]">999 (Emergency) / 101 (Police non-emergency)</div>
                      <div className="text-[11.5px] text-zinc-400 mt-0.5">UK Police &amp; Emergency Services</div>
                    </div>
                  </div>
                </a>
                <a href="tel:911" className="block rounded-[18px] bg-zinc-900/90 border border-zinc-800/80 p-3.5 hover:border-red-500/50 transition-all">
                  <div className="flex items-start gap-3">
                    <PhoneCall className="w-5 h-5 text-[#f87171] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[13.5px] font-bold text-white">United States &amp; Canada</div>
                      <div className="text-[13.5px] font-bold text-[#f87171]">911</div>
                      <div className="text-[11.5px] text-zinc-400 mt-0.5">Emergency Services Dispatch</div>
                    </div>
                  </div>
                </a>
                <a href="tel:112" className="block rounded-[18px] bg-zinc-900/90 border border-zinc-800/80 p-3.5 hover:border-red-500/50 transition-all">
                  <div className="flex items-start gap-3">
                    <PhoneCall className="w-5 h-5 text-[#f87171] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[13.5px] font-bold text-white">European Union</div>
                      <div className="text-[13.5px] font-bold text-[#f87171]">112</div>
                      <div className="text-[11.5px] text-zinc-400 mt-0.5">Pan-European Emergency Dispatch</div>
                    </div>
                  </div>
                </a>
              </div>

              <div className="mt-5 pt-3 border-t border-zinc-800/80 flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => setImmediateDanger(false)}
                  className="flex items-center gap-2 text-[13.5px] font-bold text-[#85e19e] hover:text-[#74d38e] transition-colors py-2 px-3 rounded-full hover:bg-[#85e19e]/10 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 stroke-[2.5]" />
                  <span>Danger has passed / Continue filing report</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-7">
              {/* -- 1. Agency Selection -- */}
              <div className="space-y-2.5">
                <h2 className="text-[15px] sm:text-[16px] font-bold text-[var(--text-heading)]">
                  1. Agency Selection
                </h2>
                <div>
                  <label className="block text-[13px] font-medium text-[var(--text-heading)] mb-2">
                    Choose the appropriate law enforcement agency*
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsAgencyDrawerOpen(true)}
                    className="w-full bg-[var(--bg-card)] rounded-[18px] px-4 py-3.5 flex items-center justify-between text-[14px] text-left cursor-pointer border border-[var(--border-color)] hover:border-[var(--primary)]/50 transition-all shadow-xs"
                  >
                    <span className="text-[var(--text-heading)] font-medium truncate pr-2">
                      {agency}
                    </span>
                    <ChevronDown className="w-5 h-5 text-[var(--text-muted)] shrink-0" />
                  </button>
                </div>
              </div>

              {/* -- 2. Matter Type / Case Category -- */}
              <div className="space-y-2.5">
                <h2 className="text-[15px] sm:text-[16px] font-bold text-[var(--text-heading)]">
                  2. Matter Type / Case Category
                </h2>
                <div>
                  <label className="block text-[13px] font-medium text-[var(--text-heading)] mb-2">
                    Select matter type*
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsIncidentDrawerOpen(true)}
                    className="w-full bg-[var(--bg-card)] rounded-[18px] px-4 py-3.5 flex items-center justify-between text-[14px] text-left cursor-pointer border border-[var(--border-color)] hover:border-[var(--primary)]/50 transition-all shadow-xs"
                  >
                    <span className="text-[var(--text-heading)] font-medium truncate pr-2">
                      {incidentType}
                    </span>
                    <ChevronDown className="w-5 h-5 text-[var(--text-muted)] shrink-0" />
                  </button>
                </div>
              </div>

              {/* -- 3. Incident Report -- */}
              <div className="space-y-4">
                <h2 className="text-[15px] sm:text-[16px] font-bold text-[var(--text-heading)]">
                  3. Incident Report
                </h2>

                <div>
                  <label className="block text-[13px] font-medium text-[var(--text-heading)] mb-2">
                    What Happened?* (Multi-line detailed explanation)
                  </label>
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe events in order: who was involved, amounts/damages, locations, accounts impacted, threats made, or property affected..."
                    className="w-full bg-[var(--bg-card)] rounded-[18px] p-4 text-[14px] text-[var(--text-heading)] placeholder:text-[var(--text-muted)] border border-[var(--border-color)] focus:border-[var(--primary)] focus:outline-none transition-all shadow-xs resize-none min-h-[110px]"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[var(--text-heading)] mb-2">
                    Date and time of incident*
                  </label>
                  <div
                    onClick={() => {
                      try {
                        datetimeInputRef.current?.showPicker?.();
                      } catch {
                        datetimeInputRef.current?.focus();
                      }
                    }}
                    className="relative w-full bg-[var(--bg-card)] rounded-[18px] px-4 py-3.5 flex items-center justify-between border border-[var(--border-color)] hover:border-[var(--primary)]/50 focus-within:border-[var(--primary)] transition-colors shadow-xs cursor-pointer text-left"
                  >
                    <span suppressHydrationWarning className="text-[14px] text-[var(--text-heading)] font-medium">
                      {incidentDateDisplay || "DD/MM/YYYY, 00:00 AM"}
                    </span>
                    <ChevronDown className="w-5 h-5 text-[var(--text-muted)] shrink-0 pointer-events-none" />
                    <input
                      ref={datetimeInputRef}
                      type="datetime-local"
                      value={incidentDate}
                      onChange={(e) => {
                        setIncidentDate(e.target.value);
                        setIncidentDateDisplay(formatDateTimeDisplay(e.target.value));
                      }}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full [color-scheme:dark_light]"
                      aria-label="Date and time of incident"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[var(--text-heading)] mb-2">
                    Is the incident currently ongoing?*
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setIsOngoing(true)}
                      className={`py-3.5 px-3 rounded-[18px] text-[13.5px] font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        isOngoing
                          ? "bg-[#182a20] border border-emerald-500 text-emerald-400 shadow-sm"
                          : "bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                      }`}
                    >
                      {isOngoing && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                      <span>Ongoing</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsOngoing(false)}
                      className={`py-3.5 px-3 rounded-[18px] text-[13.5px] font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        !isOngoing
                          ? "bg-[#182a20] border border-emerald-500 text-emerald-400 shadow-sm"
                          : "bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                      }`}
                    >
                      {!isOngoing && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                      <span>Concluded / Stopped</span>
                    </button>
                  </div>
                </div>

                {/* Suspect Information Accordion */}
                <div className="rounded-[18px] bg-[var(--bg-card)] border border-[var(--border-color)] overflow-hidden shadow-xs">
                  <button
                    type="button"
                    onClick={() => setIsSuspectAccordionOpen(!isSuspectAccordionOpen)}
                    className="w-full p-4 flex items-center justify-between text-left cursor-pointer hover:bg-[var(--bg-secondary)]/50 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-[14px] font-medium text-[var(--text-heading)]">
                      <User className="w-4 h-4 text-[var(--text-muted)]" />
                      <span>Suspect Information (Optional)</span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-[var(--text-muted)] transition-transform duration-200 ${
                        isSuspectAccordionOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {isSuspectAccordionOpen && (
                    <div className="p-4 pt-2 border-t border-[var(--border-color)]/60 space-y-3">
                      <input
                        type="text"
                        value={suspectName}
                        onChange={(e) => setSuspectName(e.target.value)}
                        placeholder="Suspect name, alias, or organization"
                        className="w-full bg-[var(--bg-secondary)] rounded-[14px] px-3.5 py-2.5 text-[13.5px] text-[var(--text-heading)] placeholder:text-[var(--text-muted)] border border-[var(--border-color)] focus:outline-none focus:border-[var(--primary)]"
                      />
                      <input
                        type="text"
                        value={suspectContact}
                        onChange={(e) => setSuspectContact(e.target.value)}
                        placeholder="Known phone number, account number, or handle"
                        className="w-full bg-[var(--bg-secondary)] rounded-[14px] px-3.5 py-2.5 text-[13.5px] text-[var(--text-heading)] placeholder:text-[var(--text-muted)] border border-[var(--border-color)] focus:outline-none focus:border-[var(--primary)]"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* -- 4. Evidence Upload -- */}
              <div className="space-y-3">
                <h2 className="text-[15px] sm:text-[16px] font-bold text-[var(--text-heading)]">
                  4. Evidence Upload
                </h2>
                <div>
                  <label className="block text-[13px] font-medium text-[var(--text-heading)] mb-2">
                    Any evidence available?*
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setHasEvidence(true)}
                      className={`py-3.5 px-3 rounded-[18px] text-[13.5px] font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        hasEvidence
                          ? "bg-[#182a20] border border-emerald-500 text-emerald-400 shadow-sm"
                          : "bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                      }`}
                    >
                      {hasEvidence && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                      <span>Yes (Add files)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHasEvidence(false);
                        setEvidenceFile(null);
                      }}
                      className={`py-3.5 px-3 rounded-[18px] text-[13.5px] font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        !hasEvidence
                          ? "bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-heading)] shadow-sm"
                          : "bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                      }`}
                    >
                      {!hasEvidence && <XCircle className="w-4 h-4 shrink-0 text-[var(--text-muted)]" />}
                      <span>No evidence yet</span>
                    </button>
                  </div>
                </div>

                {hasEvidence && (
                  <div>
                    <input
                      ref={evidenceInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={(e) => handleFileChange(e, setEvidenceFile)}
                      className="hidden"
                    />
                    {!evidenceFile ? (
                      <div
                        onClick={() => evidenceInputRef.current?.click()}
                        className="rounded-[22px] bg-[var(--bg-card)] p-6 border border-[var(--border-color)] shadow-xs flex flex-col items-center justify-center text-center cursor-pointer transition-all hover:border-[var(--primary)]/60"
                      >
                        <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center mb-2.5">
                          <Upload className="w-5 h-5" />
                        </div>
                        <span className="text-[14px] font-semibold text-emerald-500">Tap to upload file</span>
                        <span className="text-[12px] text-[var(--text-muted)] mt-1">Supported formats: PDF, JPG, PNG (Max 5MB)</span>
                      </div>
                    ) : (
                      <div className="rounded-[22px] bg-[var(--bg-card)] p-4 border border-[var(--border-color)] shadow-xs flex items-center justify-between">
                        <div className="flex items-center gap-3 min-w-0 pr-2">
                          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-semibold text-[var(--text-heading)] truncate">{evidenceFile.name}</p>
                            <p className="text-[11px] text-[var(--text-muted)]">{(evidenceFile.size / (1024 * 1024)).toFixed(2)} MB</p>
                          </div>
                        </div>
                        <button type="button" onClick={() => setEvidenceFile(null)} className="p-1.5 rounded-full text-[var(--text-muted)] hover:text-red-500 cursor-pointer">
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* -- 5. Privacy & Urgency Settings -- */}
              <div className="space-y-3">
                <h2 className="text-[15px] sm:text-[16px] font-bold text-[var(--text-heading)]">
                  5. Privacy &amp; Urgency Settings
                </h2>

                <div className="rounded-[22px] bg-[var(--bg-card)] p-4 sm:p-5 border border-[var(--border-color)] shadow-xs flex items-center justify-between gap-4">
                  <div className="flex-1 pr-1">
                    <h3 className="text-[14px] font-bold text-[var(--text-heading)]">Shield my identity</h3>
                    <p className="text-[12px] text-[var(--text-muted)] mt-1 leading-relaxed">
                      File through OverSite as the petitioning party. Your name and personal details remain confidential with us while our accredited liaison handles the proceedings.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShieldIdentity(!shieldIdentity)}
                    className={`w-12 h-7 rounded-full p-1 transition-colors relative cursor-pointer shrink-0 ${
                      shieldIdentity ? "bg-[#85e19e]" : "bg-[var(--border-color)]"
                    }`}
                    aria-label="Toggle shield my identity"
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white transition-transform ${
                        shieldIdentity ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                <div className="rounded-[22px] bg-[var(--bg-card)] p-4 sm:p-5 border border-[var(--border-color)] shadow-xs flex items-center justify-between gap-4">
                  <div className="flex-1 pr-1">
                    <h3 className="text-[14px] font-bold text-[var(--text-heading)]">Emergency Engagement</h3>
                    <p className="text-[12px] text-[var(--text-muted)] mt-1 leading-relaxed">
                      Request rapid dispatch of an on-call security liaison agent within 2 hours &middot; Additional expedited credits apply
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEmergencyEngagement(!emergencyEngagement)}
                    className={`w-12 h-7 rounded-full p-1 transition-colors relative cursor-pointer shrink-0 ${
                      emergencyEngagement ? "bg-[#85e19e]" : "bg-[var(--border-color)]"
                    }`}
                    aria-label="Toggle emergency engagement"
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white transition-transform ${
                        emergencyEngagement ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* -- 6. User Identity Verification -- */}
              <div className="space-y-4">
                <div>
                  <h2 className="text-[15px] sm:text-[16px] font-bold text-[var(--text-heading)]">
                    6. User Identity Verification
                  </h2>
                  <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">
                    Provide your verified personal details matching an official ID for official representation.
                  </p>
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[var(--text-heading)] mb-2">
                    Full legal name (matching official ID)*
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full legal name"
                    className="w-full bg-[var(--bg-card)] rounded-[18px] px-4 py-3.5 text-[14px] text-[var(--text-heading)] placeholder:text-[var(--text-muted)] border border-[var(--border-color)] focus:border-[var(--primary)] focus:outline-none transition-all shadow-xs"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[var(--text-heading)] mb-2">
                    Phone number (verified via OTP)*
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+234..."
                    className="w-full bg-[var(--bg-card)] rounded-[18px] px-4 py-3.5 text-[14px] text-[var(--text-heading)] placeholder:text-[var(--text-muted)] border border-[var(--border-color)] focus:border-[var(--primary)] focus:outline-none transition-all shadow-xs"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[var(--text-heading)] mb-2">
                    Email address*
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-[var(--bg-card)] rounded-[18px] px-4 py-3.5 text-[14px] text-[var(--text-heading)] placeholder:text-[var(--text-muted)] border border-[var(--border-color)] focus:border-[var(--primary)] focus:outline-none transition-all shadow-xs"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[var(--text-heading)] mb-2">
                    City and country of residence*
                  </label>
                  <input
                    type="text"
                    value={cityCountry}
                    onChange={(e) => setCityCountry(e.target.value)}
                    placeholder="e.g. Lekki, Lagos State, Nigeria"
                    className="w-full bg-[var(--bg-card)] rounded-[18px] px-4 py-3.5 text-[14px] text-[var(--text-heading)] placeholder:text-[var(--text-muted)] border border-[var(--border-color)] focus:border-[var(--primary)] focus:outline-none transition-all shadow-xs"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[var(--text-heading)] mb-0.5">
                    Government ID verification document (Optional / Recommended)
                  </label>
                  <p className="text-[12px] text-[var(--text-muted)] mb-2.5">
                    Upload official identification (NIN Slip, Passport, or Driver&apos;s License)
                  </p>
                  <input
                    ref={idInputRef}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(e) => handleFileChange(e, setIdFile)}
                    className="hidden"
                  />
                  {!idFile ? (
                    <div
                      onClick={() => idInputRef.current?.click()}
                      className="rounded-[22px] bg-[var(--bg-card)] p-6 border border-[var(--border-color)] shadow-xs flex flex-col items-center justify-center text-center cursor-pointer transition-all hover:border-[var(--primary)]/60"
                    >
                      <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center mb-2.5">
                        <Upload className="w-5 h-5" />
                      </div>
                      <span className="text-[14px] font-semibold text-emerald-500">Tap to upload file</span>
                      <span className="text-[12px] text-[var(--text-muted)] mt-1">Supported formats: PDF, JPG, PNG (Max 5MB)</span>
                    </div>
                  ) : (
                    <div className="rounded-[22px] bg-[var(--bg-card)] p-4 border border-[var(--border-color)] shadow-xs flex items-center justify-between">
                      <div className="flex items-center gap-3 min-w-0 pr-2">
                        <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                          <FileText className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-semibold text-[var(--text-heading)] truncate">{idFile.name}</p>
                          <p className="text-[11px] text-[var(--text-muted)]">{(idFile.size / (1024 * 1024)).toFixed(2)} MB</p>
                        </div>
                      </div>
                      <button type="button" onClick={() => setIdFile(null)} className="p-1.5 rounded-full text-[var(--text-muted)] hover:text-red-500 cursor-pointer">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* -- 7. Prior Authority Reports (Optional) -- */}
              <div className="space-y-3">
                <h2 className="text-[15px] sm:text-[16px] font-bold text-[var(--text-heading)]">
                  7. Prior Authority Reports (Optional)
                </h2>
                <label className="block text-[13px] font-medium text-[var(--text-heading)]">
                  Have you already reported to any authority?
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setHasReported(true)}
                    className={`py-3.5 px-4 rounded-[18px] text-[13.5px] font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      hasReported
                        ? "bg-[#182a20] border border-emerald-500 text-emerald-400 shadow-sm"
                        : "bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                    }`}
                  >
                    {hasReported && <Check className="w-4 h-4 stroke-[2.5]" />}
                    <span>Yes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setHasReported(false)}
                    className={`py-3.5 px-4 rounded-[18px] text-[13.5px] font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      !hasReported
                        ? "bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-heading)] shadow-sm"
                        : "bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                    }`}
                  >
                    {!hasReported && <XCircle className="w-4 h-4 text-[var(--text-muted)]" />}
                    <span>No</span>
                  </button>
                </div>

                {hasReported && (
                  <input
                    type="text"
                    value={existingReportRef}
                    onChange={(e) => setExistingReportRef(e.target.value)}
                    placeholder="Police station or agency name and case/diary reference number"
                    className="w-full bg-[var(--bg-card)] rounded-[18px] px-4 py-3 text-[13.5px] text-[var(--text-heading)] placeholder:text-[var(--text-muted)] border border-[var(--border-color)] focus:outline-none focus:border-[var(--primary)] mt-2"
                  />
                )}
              </div>

              {/* -- 8. Consent & Power of Attorney -- */}
              <div className="space-y-4">
                <div>
                  <h2 className="text-[15px] sm:text-[16px] font-bold text-[var(--text-heading)]">
                    8. Consent &amp; Power of Attorney
                  </h2>
                  <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                    Grant legal consent through our Service Level Agreement (SLA) or Power of Attorney so OverSite can legally act and dispatch agents on your behalf.
                  </p>
                </div>

                <div
                  onClick={() => setConsentGranted((prev) => !prev)}
                  className="rounded-[20px] bg-[var(--bg-card)] border border-[var(--border-color)] p-4 flex items-start gap-3.5 cursor-pointer select-none hover:border-[var(--primary)]/50 transition-colors"
                >
                  <div
                    className={`w-5 h-5 rounded-[6px] border shrink-0 mt-0.5 flex items-center justify-center transition-all ${
                      consentGranted
                        ? "bg-[var(--primary)] border-[var(--primary)] text-white"
                        : "border-neutral-500/70 bg-transparent"
                    }`}
                  >
                    {consentGranted && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                  </div>
                  <p className="text-[13px] text-[var(--text-heading)] leading-relaxed">
                    I hereby grant legal consent and limited Power of Attorney under this Service Level Agreement (SLA) for OverSite and its accredited liaison officers to represent me, interface with law enforcement agencies, submit representations, and dispatch verified agents on my behalf.*
                  </p>
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[var(--text-heading)] mb-2">
                    Digital signature (type your full legal name)*
                  </label>
                  <input
                    type="text"
                    value={digitalSignature}
                    onChange={(e) => setDigitalSignature(e.target.value)}
                    placeholder="Type your full legal name as digital signature"
                    className="w-full bg-[var(--bg-card)] rounded-[18px] px-4 py-3.5 text-[14px] text-[var(--text-heading)] placeholder:text-[var(--text-muted)] border border-[var(--border-color)] focus:border-[var(--primary)] focus:outline-none transition-all shadow-xs"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[var(--text-heading)] mb-2">
                    Consent date
                  </label>
                  <div
                    onClick={() => {
                      try {
                        consentDateInputRef.current?.showPicker?.();
                      } catch {
                        consentDateInputRef.current?.focus();
                      }
                    }}
                    className="relative w-full bg-[var(--bg-card)] rounded-[18px] px-4 py-3.5 flex items-center justify-between border border-[var(--border-color)] hover:border-[var(--primary)]/50 transition-colors shadow-xs cursor-pointer"
                  >
                    <span suppressHydrationWarning className="text-[14px] font-medium text-[var(--text-heading)]">
                      {consentDate || "DD/MM/YYYY"}
                    </span>
                    <Calendar className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                    <input
                      ref={consentDateInputRef}
                      type="date"
                      value={getIsoDate(consentDate)}
                      onChange={(e) => handleConsentDateChange(e.target.value)}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full [color-scheme:dark_light]"
                      aria-label="Consent date"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* -- Bottom Sticky Bar -- */}
        {!immediateDanger && (
          <div className="sticky bottom-[68px] md:bottom-0 z-40 bg-[var(--bg-body)]/95 backdrop-blur-md pt-4 pb-4 -mx-4 sm:-mx-6 px-4 sm:px-6 mt-6 border-t border-[var(--border-color)]">
            <div className="flex items-center justify-between mb-3 px-1">
              <div>
                <span className="text-[14px] font-medium text-[var(--text-muted)] block">
                  Service fee
                </span>
                <span className="text-[12px] font-semibold text-[var(--primary)] block mt-0.5">
                  {emergencyEngagement ? "Urgent 2h Dispatch SLA" : "Standard 24h Liaison SLA"}
                </span>
              </div>
              <span className="text-[18px] sm:text-[20px] font-bold text-[var(--text-heading)]">
                {creditsRequired} Credits
              </span>
            </div>

            <button
              type="button"
              disabled={!canProceed}
              onClick={handleReview}
              className="w-full py-4 rounded-full bg-[#85e19e] hover:bg-[#74d38e] active:scale-[0.98] text-zinc-950 font-bold text-[16px] transition-all shadow-md cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Review Report
            </button>
          </div>
        )}
      </div>

      {/* -- Drawer: Agency Selection -- */}
      {isAgencyDrawerOpen && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-4">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in"
            onClick={() => setIsAgencyDrawerOpen(false)}
          />
          <div
            className="relative w-full max-w-lg bg-[var(--bg-card)] rounded-t-[32px] sm:rounded-[32px] p-6 pb-10 sm:pb-8 shadow-2xl z-10 animate-in slide-in-from-bottom duration-200 max-h-[85vh] flex flex-col border border-[var(--border-color)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1 bg-[var(--border-color)] rounded-full mx-auto mb-5 shrink-0" />
            <h3 className="text-[18px] font-bold text-[var(--text-heading)] text-center mb-4 shrink-0">
              Select Agency
            </h3>
            <div className="divide-y divide-[var(--border-color)] overflow-y-auto max-h-[60vh]">
              {AGENCY_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    setAgency(opt);
                    setIsAgencyDrawerOpen(false);
                  }}
                  className={`w-full py-4 px-2 text-left text-[15px] font-medium transition-colors flex items-center justify-between cursor-pointer ${
                    agency === opt
                      ? "text-[var(--primary)] font-semibold"
                      : "text-[var(--text-body)] hover:text-[var(--primary)]"
                  }`}
                >
                  <span>{opt}</span>
                  {agency === opt && <CheckCircle2 className="w-5 h-5 text-[var(--primary)] shrink-0 ml-2" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* -- Drawer: Matter Type -- */}
      {isIncidentDrawerOpen && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-4">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in"
            onClick={() => setIsIncidentDrawerOpen(false)}
          />
          <div
            className="relative w-full max-w-lg bg-[var(--bg-card)] rounded-t-[32px] sm:rounded-[32px] p-6 pb-10 sm:pb-8 shadow-2xl z-10 animate-in slide-in-from-bottom duration-200 max-h-[85vh] flex flex-col border border-[var(--border-color)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1 bg-[var(--border-color)] rounded-full mx-auto mb-5 shrink-0" />
            <h3 className="text-[18px] font-bold text-[var(--text-heading)] text-center mb-4 shrink-0">
              Select Matter Type
            </h3>
            <div className="divide-y divide-[var(--border-color)] overflow-y-auto max-h-[60vh]">
              {MATTER_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    setIncidentType(type);
                    setIsIncidentDrawerOpen(false);
                  }}
                  className={`w-full py-4 px-2 text-left text-[15px] font-medium transition-colors flex items-center justify-between cursor-pointer ${
                    incidentType === type
                      ? "text-[var(--primary)] font-semibold"
                      : "text-[var(--text-body)] hover:text-[var(--primary)]"
                  }`}
                >
                  <span>{type}</span>
                  {incidentType === type && <CheckCircle2 className="w-5 h-5 text-[var(--primary)] shrink-0 ml-2" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
