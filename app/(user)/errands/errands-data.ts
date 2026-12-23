export interface ErrandOption {
  id: string;
  title: string;
  subtitle: string;
  label: string;
  placeholder: string;
  locationPlaceholder: string;
}

export const ERRAND_OPTIONS: ErrandOption[] = [
  {
    id: "document-delivery",
    title: "Document delivery",
    subtitle: "Pick and drop off papers, files, or certificates",
    label: "What documents should we pick up and deliver?",
    placeholder: "Describe the documents, who to collect them from, and who should receive them (include names and phone numbers)...",
    locationPlaceholder: "Pickup address",
  },
  {
    id: "building-material",
    title: "Building material cost",
    subtitle: "Find out current pricing for building material",
    label: "What materials should we price?",
    placeholder: "List the materials, brands, and quantities (e.g. 100 bags of Dangote 42.5R cement, 12mm iron rods per ton, 20-ton tipper of sharp sand)...",
    locationPlaceholder: "Preferred market or supplier area (e.g. Odunade, Alaba, or Lekki depots)",
  },
  {
    id: "utility-payment",
    title: "Utility bill payment",
    subtitle: "Pay for utility, rent or levies",
    label: "Bill & payment details",
    placeholder: "Enter the utility provider or estate office (e.g. EKEDC, Ikeja Electric, Estate Association), your meter or account number, and the amount to pay...",
    locationPlaceholder: "Property or billing office address",
  },
  {
    id: "tenant-verification",
    title: "Tenant verification visit",
    subtitle: "Discreet on-site visit to verify occupants & usage",
    label: "Tenant & property details",
    placeholder: "Share the property/unit description, expected occupant details, and what you want verified on-site...",
    locationPlaceholder: "Property address",
  },
  {
    id: "government-registry",
    title: "Government registry retrieval",
    subtitle: "Obtain certified true copies from lands bureau, CAC, probate",
    label: "Registry & document details",
    placeholder: "Specify the registry (e.g. Lands Bureau, CAC, Probate), file/reference numbers, and the certified copies needed...",
    locationPlaceholder: "Registry office or city",
  },
  {
    id: "parcel-pickup",
    title: "Parcel pickup",
    subtitle: "Collect package on your behalf and deliver safely",
    label: "Package & pickup details",
    placeholder: "Describe the package, waybill or tracking number, contact person at pickup, and where to deliver it...",
    locationPlaceholder: "Park, courier depot, or pickup address",
  },
  {
    id: "something-else",
    title: "Custom errand",
    subtitle: "Describe bespoke ground missions with agent assistance",
    label: "What do you need our field agent to do?",
    placeholder: "Explain step by step what you need checked or completed, who our agent should meet, and what proof you want back...",
    locationPlaceholder: "Address or area for this errand",
  },
];

export const ERRAND_TITLES: Record<string, string> = {
  "document-delivery": "Document delivery",
  "building-material": "Building material cost",
  "utility-payment": "Utility bill payment",
  "tenant-verification": "Tenant verification visit",
  "government-registry": "Government registry retrieval",
  "parcel-pickup": "Parcel pickup",
  "something-else": "Custom errand",
};

export function getErrandTitle(id?: string | null): string {
  if (!id) return "Quick Errand Task";
  const matched = ERRAND_OPTIONS.find((opt) => opt.id === id);
  return matched?.title || ERRAND_TITLES[id] || "Quick Errand Task";
}
