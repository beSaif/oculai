import type { CheckKey } from "@/lib/types";

export type InboxTab = "all" | "pay" | "review" | "dontpay" | "wrong";

/** Saved views above the table (Queue.dc.html). */
export const INBOX_TABS: ReadonlyArray<readonly [InboxTab, string]> = [
  ["all", "All"],
  ["pay", "Pay"],
  ["review", "Needs review"],
  ["dontpay", "Don’t pay"],
];

/** Shown when a tab has no rows and no search is active. */
export const TAB_EMPTY: Record<InboxTab, string> = {
  all: "No invoices yet.",
  pay: "No invoices marked Pay.",
  dontpay: "No invoices marked Don’t pay.",
  review: "Nothing needs review.",
  wrong: "The model got every decision right.",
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
