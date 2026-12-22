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
    id: "building-material",
    title: "Building material prices",
    subtitle: "Get current market prices from local suppliers",
    label: "What materials should we price?",
    placeholder: "List the materials, brands, and quantities (e.g. 100 bags of Dangote 42.5R cement, 12mm iron rods per ton, 20-ton tipper of sharp sand)...",
    locationPlaceholder: "Preferred market or supplier area (e.g. Odunade, Alaba, or Lekki depots)",
  },
  {
    id: "document-delivery",
    title: "Document pickup & delivery",
    subtitle: "Pick up and deliver documents safely",
    label: "What documents should we pick up and deliver?",
    placeholder: "Describe the documents, who to collect them from, and who should receive them (include names and phone numbers)...",
    locationPlaceholder: "Pickup address",
  },
  {
    id: "utility-payment",
    title: "Utility & levy payment",
    subtitle: "Pay electricity, water, land use charge, or estate dues",
    label: "Bill & payment details",
    placeholder: "Enter the utility provider or estate office (e.g. EKEDC, Ikeja Electric, Estate Association), your meter or account number, and the amount to pay...",
    locationPlaceholder: "Property or billing office address",
  },
  {
    id: "parcel-pickup",
    title: "Parcel pickup",
    subtitle: "Collect a package on your behalf",
    label: "Package & pickup details",
    placeholder: "Describe the package, waybill or tracking number, contact person at pickup, and where to deliver it...",
    locationPlaceholder: "Park, courier depot, or pickup address",
  },
  {
    id: "something-else",
    title: "Something else",
    subtitle: "Tell us what you need done on the ground",
    label: "What do you need our field agent to do?",
    placeholder: "Explain step by step what you need checked or completed, who our agent should meet, and what proof you want back...",
    locationPlaceholder: "Address or area for this errand",
  },
];

export const ERRAND_TITLES: Record<string, string> = {
  "building-material": "Building material prices",
  "document-delivery": "Document pickup & delivery",
  "utility-payment": "Utility & levy payment",
  "parcel-pickup": "Parcel pickup",
  "something-else": "Something else",
};

export function getErrandTitle(id?: string | null): string {
  if (!id) return "Quick Errand Task";
  const matched = ERRAND_OPTIONS.find((opt) => opt.id === id);
  return matched?.title || ERRAND_TITLES[id] || "Quick Errand Task";
}
