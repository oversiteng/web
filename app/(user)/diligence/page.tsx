"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Upload,
  FileText,
  X,
  Building2,
  User,
} from "lucide-react";

interface DueDiligenceTier {
  id: string;
  tierNumber: number;
  title: string;
  price: number;
  priceFormatted: string;
  turnaround: string;
  scope: string;
}

const DUE_DILIGENCE_TIERS: DueDiligenceTier[] = [
  {
    id: "tier-1",
    tierNumber: 1,
    title: "Tier 1 • Basic Identity",
    price: 8000,
    priceFormatted: "20 Credits",
    turnaround: "12 to 24 hrs",
    scope: "Identity & record check, address visit, public profile review",
  },
  {
    id: "tier-2",
    tierNumber: 2,
    title: "Tier 2 • Business & Vendor",
    price: 15000,
    priceFormatted: "40 Credits",
    turnaround: "24 to 48 hrs",
    scope: "CAC registration, office visit, directors & trade references",
  },
  {
    id: "tier-3",
    tierNumber: 3,
    title: "Tier 3 • Deep Background",
    price: 30000,
    priceFormatted: "60 Credits",
    turnaround: "48 to 72 hrs",
    scope: "Court records, EFCC/ICPC watchlists, compliance clearance",
  },
  {
    id: "tier-4",
    tierNumber: 4,
    title: "Tier 4 • Dispute Report",
    price: 50000,
    priceFormatted: "100 Credits",
    turnaround: "72 hrs+",
    scope: "On-site investigation, field photos, neighbor & witness interviews",
  },
];

export default function DueDiligenceFormPage() {
  const router = useRouter();

  // Form State
  const [subjectType, setSubjectType] = useState<"individual" | "business">("individual");
  const [targetName, setTargetName] = useState("");
  const [rcNin, setRcNin] = useState("");
  const [subjectAddress, setSubjectAddress] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [specificNotes, setSpecificNotes] = useState("");
  const [selectedTierId, setSelectedTierId] = useState<string>("tier-2");
  const [attachedFile, setAttachedFile] = useState<File | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedTier =
    DUE_DILIGENCE_TIERS.find((t) => t.id === selectedTierId) ||
    DUE_DILIGENCE_TIERS[1];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setAttachedFile(e.target.files[0]);
    }
  };

  const handleRemoveFile = (e: React.MouseEvent) => {
    e.stopPropagation();
    setAttachedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const canProceed = targetName.trim().length >= 2;

  const handleReview = () => {
    if (!canProceed) return;

    const draft = {
      subjectType,
      targetName: targetName.trim(),
      rcNin: subjectType === "business" ? rcNin.trim() : "",
      address: subjectAddress.trim(),
      phoneNumber: phoneNumber.trim(),
      specificNotes: specificNotes.trim(),
      tierId: selectedTier.id,
      tierTitle: selectedTier.title,
      tierPrice: selectedTier.price,
      tierTurnaround: selectedTier.turnaround,
      tierScope: selectedTier.scope,
      fileName: attachedFile ? attachedFile.name : null,
    };

    sessionStorage.setItem("oversite_diligence_draft", JSON.stringify(draft));

    const query = new URLSearchParams({
      type: subjectType,
      name: targetName.trim(),
      tier: selectedTier.id,
      price: selectedTier.price.toString(),
    });

    router.push(`/diligence/review?${query.toString()}`);
  };

  return (
    <div className="bg-(--bg-body) min-h-[calc(100dvh-150px)] md:min-h-[calc(100vh-80px)] text-(--text-heading) transition-colors duration-150">
      <div className="max-w-xl mx-auto min-h-[calc(100dvh-150px)] md:min-h-[calc(100vh-80px)] flex flex-col justify-between px-4 sm:px-6 py-4">
        <div>
          {/* -- Top Header -- */}
          <div className="relative flex items-center justify-center py-3 mb-4">
            <button
              type="button"
              onClick={() => router.push("/dashboard")}
              className="absolute left-0 p-2 -ml-2 text-(--text-heading) hover:opacity-75 transition-opacity cursor-pointer"
              aria-label="Back"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-[17px] sm:text-[18px] font-bold text-(--text-heading) tracking-tight">
              Due Diligence
            </h1>
          </div>

          <div className="space-y-4">
            {/* Field 1: Who are you checking? */}
            <div>
              <label className="block text-[13.5px] font-semibold text-(--text-heading) mb-2">
                Who are you checking?
              </label>

              {/* Segmented Toggle Pill */}
              <div className="w-full bg-(--bg-card) rounded-full p-1 flex items-center border border-(--border-color) shadow-xs">
                <button
                  type="button"
                  onClick={() => setSubjectType("individual")}
                  className={`w-1/2 py-2.5 rounded-full text-[13.5px] font-semibold flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer ${subjectType === "individual"
                      ? "bg-(--primary) text-white shadow-xs"
                      : "text-(--text-muted) hover:text-(--text-heading)"
                    }`}
                >
                  {subjectType === "individual" && <Check className="w-4 h-4 stroke-[2.5]" />}
                  <span>Individual</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSubjectType("business")}
                  className={`w-1/2 py-2.5 rounded-full text-[13.5px] font-semibold flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer ${subjectType === "business"
                      ? "bg-(--primary) text-white shadow-xs"
                      : "text-(--text-muted) hover:text-(--text-heading)"
                    }`}
                >
                  {subjectType === "business" && <Check className="w-4 h-4 stroke-[2.5]" />}
                  <span>Business</span>
                </button>
              </div>
            </div>

            {/* Field 2: Company / Business Name or Full Name of Individual */}
            <div>
              <label className="block text-[13.5px] font-semibold text-(--text-heading) mb-2">
                {subjectType === "business" ? "Company / Business Name" : "Full Name of Individual"}
              </label>
              <input
                type="text"
                value={targetName}
                onChange={(e) => setTargetName(e.target.value)}
                placeholder={subjectType === "business" ? "e.g. Primewater Holdings Ltd" : "e.g. Chinedu Okafor"}
                className="w-full bg-(--bg-card) rounded-[20px] px-4 py-3.5 text-[14px] text-(--text-heading) placeholder:text-(--text-muted) border border-(--border-color) focus:border-(--primary) focus:outline-none transition-all shadow-xs"
              />
            </div>

            {/* Field 3: RC / BN Number (Business only - never collect NIN/BVN) */}
            {subjectType === "business" && (
              <div>
                <label className="block text-[13.5px] font-semibold text-(--text-heading) mb-2">
                  RC / BN Number
                </label>
                <input
                  type="text"
                  value={rcNin}
                  onChange={(e) => setRcNin(e.target.value)}
                  placeholder="e.g. RC-998811"
                  className="w-full bg-(--bg-card) rounded-[20px] px-4 py-3.5 text-[14px] text-(--text-heading) placeholder:text-(--text-muted) border border-(--border-color) focus:border-(--primary) focus:outline-none transition-all shadow-xs"
                />
              </div>
            )}

            {/* Field 3b: Registered Office / Residential Address */}
            <div>
              <label className="block text-[13.5px] font-semibold text-(--text-heading) mb-2">
                {subjectType === "business" ? "Registered Office Address" : "Residential / Known Address"}
              </label>
              <input
                type="text"
                value={subjectAddress}
                onChange={(e) => setSubjectAddress(e.target.value)}
                placeholder="e.g. Plot 12, Admiralty Way, Lekki Phase 1"
                className="w-full bg-(--bg-card) rounded-[20px] px-4 py-3.5 text-[14px] text-(--text-heading) placeholder:text-(--text-muted) border border-(--border-color) focus:border-(--primary) focus:outline-none transition-all shadow-xs"
              />
            </div>

            {/* Field 4: Phone Number */}
            <div>
              <label className="block text-[13.5px] font-semibold text-(--text-heading) mb-2">
                Phone Number
              </label>
              <div className="w-full bg-(--bg-card) rounded-[20px] px-4 py-2.5 flex items-center shadow-xs border border-(--border-color) focus-within:border-(--primary) transition-all">
                <span className="text-[14px] font-semibold text-(--text-heading) pr-3 select-none">
                  +234
                </span>
                <span className="text-(--border-color) pr-3 select-none">
                  |
                </span>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="801 234 5678"
                  className="w-full bg-transparent text-[14px] text-(--text-heading) placeholder:text-(--text-muted) focus:outline-none"
                />
              </div>
            </div>

            {/* Field 5: Anything specific we should look into? */}
            <div>
              <label className="block text-[13.5px] font-semibold text-(--text-heading) mb-2">
                Anything specific we should look into?
              </label>
              <textarea
                rows={4}
                value={specificNotes}
                onChange={(e) => setSpecificNotes(e.target.value)}
                placeholder="Share specific concerns, references, or history to verify..."
                className="w-full bg-(--bg-card) rounded-[22px] p-4 text-[14px] text-(--text-heading) placeholder:text-(--text-muted) border border-(--border-color) focus:border-(--primary) focus:outline-none transition-all shadow-xs resize-none"
              />
            </div>

            {/* Section 6: Depth of check */}
            <div>
              <label className="block text-[13.5px] font-semibold text-(--text-heading) mb-2">
                Depth of check
              </label>

              <div className="space-y-3">
                {DUE_DILIGENCE_TIERS.map((tier) => {
                  const isSelected = selectedTierId === tier.id;
                  return (
                    <div
                      key={tier.id}
                      onClick={() => setSelectedTierId(tier.id)}
                      className={`w-full p-4 sm:p-5 rounded-[20px] cursor-pointer transition-all duration-150 flex items-start gap-3.5 shadow-xs bg-(--bg-card) ${isSelected
                          ? "border-2 border-(--primary) shadow-sm"
                          : "border border-(--border-color) hover:border-(--border-color)/80"
                        }`}
                    >
                      {/* Radio Circle */}
                      <div className="mt-0.5 shrink-0">
                        <div
                          className={`w-5 h-5 rounded-full border flex items-center justify-center transition-all ${isSelected
                              ? "border-(--primary) bg-transparent"
                              : "border-(--border-color) bg-transparent"
                            }`}
                        >
                          {isSelected && (
                            <div className="w-2.5 h-2.5 rounded-full bg-(--primary)" />
                          )}
                        </div>
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-[14.5px] sm:text-[15px] font-bold text-(--text-heading) leading-snug">
                            {tier.title}
                          </h3>
                          <span className="text-[14.5px] sm:text-[15px] font-bold text-(--text-heading) shrink-0">
                            {tier.priceFormatted}
                          </span>
                        </div>
                        <p className="text-[12px] sm:text-[12.5px] text-(--text-muted) mt-1 leading-normal">
                          {tier.turnaround} • {tier.scope}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Section 7: Upload file */}
            <div>
              <label className="block text-[13.5px] font-semibold text-(--text-heading) mb-2">
                Supporting documents (optional)
              </label>

              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={handleFileChange}
                className="hidden"
              />

              {!attachedFile ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full bg-(--bg-card) rounded-[22px] p-6 text-center cursor-pointer border border-(--border-color) hover:border-(--border-color)/80 transition-colors shadow-xs group"
                >
                  <div className="w-12 h-12 rounded-full bg-(--primary-light) flex items-center justify-center mx-auto mb-2 text-(--primary) group-hover:scale-105 transition-transform">
                    <Upload className="w-6 h-6 stroke-[2]" />
                  </div>
                  <p className="text-[14px] font-semibold text-(--primary)">
                    Tap to upload ID, CAC document, or invoice
                  </p>
                  <p className="text-[12px] text-(--text-muted) mt-1">
                    Supported formats: PDF, JPG, PNG (Max 5MB)
                  </p>
                </div>
              ) : (
                <div className="w-full bg-(--bg-card) rounded-[22px] p-4 flex items-center justify-between shadow-xs border border-(--border-color)">
                  <div className="flex items-center gap-3 truncate pr-2">
                    <div className="w-10 h-10 rounded-xl bg-(--primary-light) text-(--primary) flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="truncate">
                      <p className="text-[13.5px] font-semibold text-(--text-heading) truncate">
                        {attachedFile.name}
                      </p>
                      <p className="text-[11.5px] text-(--text-muted)">
                        {(attachedFile.size / 1024 / 1024).toFixed(2)} MB
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemoveFile}
                    className="p-1.5 text-(--text-muted) hover:text-red-500 transition-colors cursor-pointer"
                    title="Remove file"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* -- Bottom Sticky Bar -- */}
        <div className="sticky bottom-[68px] md:bottom-0 z-40 bg-(--bg-body)/95 backdrop-blur-md pt-4 pb-4 -mx-4 sm:-mx-6 px-4 sm:px-6 mt-6 border-t border-(--border-color)">
          <div className="flex items-center justify-between mb-3 px-1">
            <span className="text-[14px] font-medium text-(--text-muted)">
              Service fee
            </span>
            <span className="text-[18px] sm:text-[20px] font-bold text-(--text-heading)">
              {selectedTier.priceFormatted}
            </span>
          </div>

          <button
            type="button"
            disabled={!canProceed}
            onClick={handleReview}
            className="w-full py-3.5 sm:py-4 rounded-full bg-(--primary) hover:bg-(--primary-hover) active:scale-[0.98] text-white font-bold text-[16px] transition-all shadow-md cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Review
          </button>
        </div>
      </div>
    </div>
  );
}
