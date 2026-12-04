import type { CheckKey, Decision, InvoiceStatus, Lang, Source } from "./types";

/** "Today" in the mock world. All relative dates are computed from this. */
export const TODAY = "2026-12-04";

/** EUR → CHF rate used for totals. */
export const FX_EUR_CHF = 0.94;

export const CHECKS: ReadonlyArray<readonly [CheckKey, string]> = [
  ["vendor", "Vendor in master data"],
  ["iban", "IBAN matches vendor"],
  ["duplicate", "Not paid before"],
  ["po", "Within purchase order"],
  ["totals", "Totals add up"],
  ["tamper", "Document not altered"],
];

export const SOURCE_LABEL: Record<Source, string> = {
  PDF: "PDF",
  Scan: "Scan",
  Photo: "Phone photo",
};

export const LANG_LABEL: Record<Lang, string> = {
  DE: "German",
  FR: "French",
  IT: "Italian",
  EN: "English",
};

/** label, text colour, background, border */
export const DECISION_STYLE: Record<Decision, readonly [string, string, string, string]> = {
  pay: ["Pay", "#166534", "#f0fdf4", "#bbf7d0"],
  review: ["Needs review", "#9a3412", "#fff7ed", "#fed7aa"],
  not_pay: ["Don’t pay", "#b42318", "#fef3f2", "#fecdca"],
};

/** label, text colour */
export const STATUS_STYLE: Record<InvoiceStatus, readonly [string, string]> = {
  open: ["Open", "#525252"],
  released: ["Released", "#166534"],
  blocked: ["Blocked", "#b42318"],
  overridden: ["Overridden", "#9a3412"],
};
