/**
 * Shared data shapes. This is the contract with the backend team: their batch run
 * writes JSON in these shapes, and the live Modal endpoint returns an `Invoice`.
 * Change it only with the backend team's agreement.
 */

export type Lang = "DE" | "FR" | "IT" | "EN";
export type Source = "PDF" | "Scan" | "Photo";
export type Currency = "CHF" | "EUR";

/** The system's answer. `review` = all checks pass but a field was read with low confidence. */
export type Decision = "pay" | "not_pay" | "review";

/** Where the invoice is in the AP workflow. */
export type InvoiceStatus = "open" | "released" | "blocked" | "overridden";

/** The six checks every invoice goes through, in display order. */
export type CheckKey = "vendor" | "iban" | "duplicate" | "po" | "totals" | "tamper";

export interface Invoice {
  id: string;
  vendor: string;
  /** Vendor id in the master data; null when the vendor is unknown. */
  vid: string | null;
  lang: Lang;
  source: Source;
  file: string;
  number: string;
  /** Issue date, YYYY-MM-DD. */
  date: string;
  /** Due date, YYYY-MM-DD. */
  due: string;
  /** Purchase order number, or "—" when there is none. */
  po: string;
  cur: Currency;
  total: number;
  decision: Decision;
  status: InvoiceStatus;
  /** Mean OCR confidence, 0..1. */
  ocr: number;
  /** Lowest field confidence, 0..1. */
  minConf: number;
  /**
   * How far the model's extraction agrees with the deterministic parsers (QR payload,
   * regex, checksums), 0..1. Basis of the model risk (R1).
   */
  model: number;
  /** The check that failed, if any. */
  failed: CheckKey | null;
  /** One-sentence explanation of the decision. */
  reason: string;
  /** When it arrived, YYYY-MM-DDTHH:mm. */
  received: string;
}
