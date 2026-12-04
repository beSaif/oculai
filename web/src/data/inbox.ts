import type { CheckKey } from "@/lib/types";

export type InboxTab = "all" | "pay" | "fixed" | "dontpay" | "credit";

/**
 * Saved views above the table, one per outcome. "Payable after fix" and "Credit notes"
 * only appear when they have invoices: an invoice only becomes payable after fix once a
 * person changed something on it.
 */
export const INBOX_TABS: ReadonlyArray<readonly [InboxTab, string]> = [
  ["all", "All"],
  ["pay", "Pay"],
  ["fixed", "Payable after fix"],
  ["dontpay", "Don’t pay"],
  ["credit", "Credit notes"],
];
export const OPTIONAL_TABS: ReadonlySet<InboxTab> = new Set(["fixed", "credit"]);

/** Shown when a tab has no rows and no search is active. */
export const TAB_EMPTY: Record<InboxTab, string> = {
  all: "No invoices yet.",
  pay: "No invoices marked Pay.",
  dontpay: "No invoices marked Don’t pay.",
  fixed: "Nothing fixed yet.",
  credit: "No credit notes.",
};

/** Short text for the Issue column, by failed check. */
export const ISSUE_TEXT: Record<CheckKey, string> = {
  iban: "IBAN differs from vendor record",
  duplicate: "Already paid on 12 Nov",
  po: "18% over the PO",
  vendor: "Unknown vendor, no PO",
  tamper: "PDF edited after it was issued",
  totals: "Total off by CHF 0.05",
};

export const ISSUE_REVIEW = "Total read below 0.85";
export const ISSUE_NONE = "All checks pass";

/** Name of the AP lead invoices are sent to. */
export const AP_LEAD = "Lea M. (AP lead)";
export const CSV_FILE = "invoices_2026-12-04.csv";
