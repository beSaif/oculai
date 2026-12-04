/**
 * Mock evaluation results for the Accuracy screen (Evaluation.dc.html).
 * Scored on 400 labelled invoices. Replace with the real run.
 */

export const EVAL_N = 400;

/** Invoices per language, in the order DE, FR, IT, EN. Used as weights for the "All" column. */
export const LANG_WEIGHTS = [160, 100, 70, 70] as const;

export interface ThresholdStep {
  t: string;
  /** Invoices decided without a person. */
  auto: number;
  /** Wrong decisions among the auto-decided. */
  err: number;
  /** False pays among the auto-decided. */
  fp: number;
  note: string;
}

/** Precomputed on the 400 labelled invoices. Index 3 (0.85) is the current setting. */
export const THRESHOLDS: ThresholdStep[] = [
  { t: "0.70", auto: 388, err: 12, fp: 2, note: "Fast, but 2 frauds would slip through on this set." },
  { t: "0.75", auto: 378, err: 9, fp: 2, note: "Still lets both false pays through." },
  { t: "0.80", auto: 364, err: 6, fp: 1, note: "One false pay remains among auto-decided invoices." },
  { t: "0.85", auto: 346, err: 3, fp: 1, note: "The current setting: one false pay left, a manageable review pile." },
  { t: "0.90", auto: 316, err: 2, fp: 0, note: "No false pays on this set, but over 50% more review work than 0.85." },
  { t: "0.95", auto: 258, err: 1, fp: 0, note: "Safest, but a third of all invoices land on a desk." },
];
export const CURRENT_THRESHOLD = 3;

/** [label, key, exact-match % for DE, FR, IT, EN] */
export const FIELDS: ReadonlyArray<readonly [string, string, readonly [number, number, number, number]]> = [
  ["Vendor name", "vendor_name", [99.4, 99.0, 98.6, 99.3]],
  ["Invoice number", "invoice_number", [98.8, 98.0, 97.1, 98.6]],
  ["Invoice date", "invoice_date", [98.1, 96.0, 95.7, 98.6]],
  ["Due date", "due_date", [95.0, 93.0, 92.9, 95.7]],
  ["PO number", "po_number", [97.5, 96.0, 95.7, 97.1]],
  ["VAT ID", "vat_id", [97.5, 95.0, 94.3, 92.9]],
  ["IBAN", "iban", [99.4, 99.0, 98.6, 98.6]],
  ["Currency", "currency", [100.0, 100.0, 100.0, 99.3]],
  ["Net amount", "net_amount", [97.5, 96.0, 95.7, 97.1]],
  ["VAT amount", "vat_amount", [96.3, 95.0, 94.3, 95.7]],
  ["Total amount", "total_amount", [98.8, 98.0, 97.1, 98.6]],
];

export interface SourceRow {
  name: string;
  n: number;
  ok: number;
  fields: string;
  ocr: string;
  time: string;
}

export const SOURCES: SourceRow[] = [
  { name: "PDF", n: 220, ok: 217, fields: "98.9%", ocr: "99.6%", time: "5.4 s" },
  { name: "Scan", n: 110, ok: 105, fields: "96.1%", ocr: "97.9%", time: "6.8 s" },
  { name: "Phone photo", n: 70, ok: 64, fields: "91.8%", ocr: "94.1%", time: "8.3 s" },
];

/** [reason, caught, of] */
export const CAUGHT: ReadonlyArray<readonly [string, number, number]> = [
  ["Changed IBAN (fraud)", 22, 22],
  ["Duplicate", 24, 24],
  ["Over the PO", 19, 20],
  ["Unknown vendor", 18, 18],
  ["Tampered document", 15, 16],
];

export const MODELS = [
  { name: "Apertus 70B", role: "Decision and plain-language reason, from extracted fields plus DB check results", time: "1.2 s median" },
  { name: "Apertus 8B", role: "Field extraction: the 11 fields, with per-field confidence", time: "2.6 s median" },
  { name: "Open OCR model (placeholder)", role: "Text and layout from PDFs, scans and phone photos", time: "2.1 s median" },
] as const;

export const CORRECTIONS = [
  { id: "C-0139", invoice: "Hotel Les Trois Rois · 88412", said: "Don't pay", truth: "Pay", cause: "Rounding to 5 Rappen treated as a totals error" },
  { id: "C-0138", invoice: "Garage Rossi SA · R-551", said: "Pay", truth: "Pay, due date wrong", cause: 'Handwritten "30 gg d.f.m." read as 30 days' },
  { id: "C-0137", invoice: "CleanTeam Basel · CT-10-2026", said: "Needs review", truth: "Pay", cause: "Faint scan, total read at 0.81" },
] as const;
