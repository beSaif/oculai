/** Mock data for the Other documents screen (OtherDocs.dc.html). */

export interface DocTypeRow {
  type: string;
  /** Keywords it looks for, in DE · FR · IT · EN. */
  words: string;
  thisWeek: number;
  action: string;
}

export const DOC_TYPES_TOTAL = 122;

export const DOC_TYPES: DocTypeRow[] = [
  { type: "Invoice", words: "Rechnung · facture · fattura · invoice", thisWeek: 112, action: "Checked and decided" },
  { type: "Credit note", words: "Gutschrift · avoir · nota di credito · credit note", thisWeek: 3, action: "Netted against its invoice" },
  { type: "Payment reminder", words: "Mahnung · rappel · sollecito · reminder", thisWeek: 2, action: "Matched, never paid" },
  { type: "Partial invoice", words: "Teilrechnung · acompte · acconto · instalment", thisWeek: 1, action: "Checked against what is left on the PO" },
  { type: "Not an invoice", words: "Lieferschein · bulletin de livraison · bolla · receipt", thisWeek: 4, action: "Archived or attached" },
];

export interface DocPage {
  label: string;
  note: string;
  /** Indexes of the skeleton lines highlighted as read by OCR. */
  highlight: number[];
}

/** Pages of the Swisscom multi-page example. */
export const MULTI_PAGE: DocPage[] = [
  { label: "Page 1", note: "summary, total", highlight: [1, 4] },
  { label: "Page 2", note: "call details", highlight: [] },
  { label: "Page 3", note: "call details", highlight: [] },
  { label: "Page 4", note: "QR-bill", highlight: [1, 4] },
];
