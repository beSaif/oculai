/** Mock data for the side-by-side screen (design/Compare.dc.html). */

export type CompareTab = "dup" | "po";

export const COMPARE_TABS: ReadonlyArray<{ id: CompareTab; invoiceId: string; label: string; crumb: string }> = [
  {
    id: "dup",
    invoiceId: "inv-003",
    label: "Duplicate · Tipografia Ticino Sagl · FT 2026/118",
    crumb: "Tipografia Ticino Sagl · FT 2026/118",
  },
  {
    id: "po",
    invoiceId: "inv-005",
    label: "Over the PO · Alpenfrisch GmbH · 2026-3307",
    crumb: "Alpenfrisch GmbH · 2026-3307",
  },
];

/** The printed invoice both copies show (Tipografia Ticino, FT 2026/118). */
export const DUP_DOC = {
  vendor: "Tipografia Ticino Sagl",
  address: "Via Nassa 5, 6900 Lugano",
  number: "FT 2026/118",
  date: "03.11.2026",
  lines: [
    ["Brochure A4, 500 copie, 4/4 colori", "833.00"],
    ["Impaginazione e prova di stampa", "147.00"],
  ] as const,
  total: "980.00",
  iban: "CH44 3199 9123 0008 8901 2",
  po: "PO-87652",
};

/** Field-by-field comparison: [field, today, paid 12 Nov, same? (null = tick)]. */
export const DUP_FIELDS: ReadonlyArray<{ field: string; today: string; paid: string; todayNote?: boolean; same?: string }> = [
  { field: "Invoice number", today: "FT 2026/118", paid: "FT 2026/118" },
  { field: "Invoice date", today: "03.11.2026", paid: "03.11.2026" },
  { field: "Amount", today: "CHF 980.00", paid: "CHF 980.00" },
  { field: "IBAN", today: "CH44 …8901 2", paid: "CH44 …8901 2" },
  { field: "PO", today: "PO-87652", paid: "PO-87652" },
  { field: "Page image", today: "same page, 97% similar", paid: "" },
  { field: "Difference", today: 'handwritten "2° sollecito"', paid: "paid stamp", todayNote: true, same: "reminder" },
];

/** Invoice 2026-3307 against PO-88054: [line, ordered, PO amount, invoiced, difference]. */
export const PO_LINES: ReadonlyArray<readonly [string, string, string, string, string]> = [
  ["Catering Team-Event", "60 people × 38.00", "2'280.00", "2'690.40", "+410.40 (+18%)"],
  ["Getränke", "flat rate", "480.00", "566.40", "+86.40 (+18%)"],
  ["Service-Personal", "20 h × 12.00", "240.00", "283.20", "+43.20 (+18%)"],
];
export const PO_TOTAL = { po: "3'000.00", invoiced: "3'540.00", diff: "+540.00 (+18.0%)" };

export type PoOption = "credit" | "raise" | "partial";

export const PO_OPTIONS: ReadonlyArray<{ id: PoOption; label: string; sub: string; go: string; done: string }> = [
  {
    id: "credit",
    label: "Ask for a credit note of CHF 540.00",
    sub: "Email Jonas Keller in German. Pay 3'000.00 once it arrives.",
    go: "Send credit note request",
    done: "Email sent to Jonas Keller asking for a credit note of CHF 540.00. The invoice waits in Inbox.",
  },
  {
    id: "raise",
    label: "Ask L. Brunner to raise the PO",
    sub: "HR approves the new price, then the full 3'540.00 is paid.",
    go: "Send PO change request",
    done: "Request sent to L. Brunner, HR. You will see the new PO here once she approves.",
  },
  {
    id: "partial",
    label: "Pay CHF 3'000.00 now, hold 540.00",
    sub: "Needs AP lead approval. The rest waits for a credit note.",
    go: "Send to AP lead",
    done: "Sent to Lea M. to approve a partial payment of CHF 3'000.00.",
  },
];
