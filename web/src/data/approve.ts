/** Mock data for the AP lead's phone approval screen (Mobile.dc.html). */
import type { Currency } from "@/lib/types";

export type ApprovalKind = "block" | "override";
export type ApprovalEvidence = "iban" | "totals" | "vendor";
export type ApprovalAct = "block" | "keep" | "release" | "ask";

export interface ApprovalItem {
  /** Invoice id in `src/data/invoices.ts`. */
  id: string;
  vendor: string;
  number: string;
  cur: Currency;
  total: number;
  /** Total in CHF (EUR at 0.94). */
  chf: number;
  kind: ApprovalKind;
  evidence: ApprovalEvidence;
  tag: string;
  tagRed: boolean;
  /** HH:mm Saif sent it. */
  sent: string;
  due: string;
  dueNote: string;
  verdictNote: string;
  reason: string;
  note: string;
}

export const AP_LEAD = "Lea M.";

export const APPROVAL_ITEMS: ApprovalItem[] = [
  { id: "inv-002", vendor: "Bureau Lemaire SA", number: "F-7781", cur: "CHF", total: 12400.0, chf: 12400.0, kind: "block", evidence: "iban",
    tag: "Blocked: suspected fraud", tagRed: true, sent: "08:52", due: "5 Dec", dueNote: "due tomorrow",
    verdictNote: "Blocked by Saif, needs your sign-off",
    reason: "The IBAN on the invoice differs from the one on file. Possible payment fraud: the change request came from a look-alike email domain.",
    note: "Blocked it. The bank change came from bureau-lemaire-sa.ch, not their usual domain, and they want payment in 7 days instead of 30. I can do the call-back on the number in our record today if you want." },
  { id: "inv-011", vendor: "Hotel Les Trois Rois", number: "88412", cur: "CHF", total: 3120.8, chf: 3120.8, kind: "override", evidence: "totals",
    tag: "Override request", tagRed: false, sent: "09:14", due: "22 Dec", dueNote: "due in 18 days",
    verdictNote: "Saif asks to pay anyway",
    reason: "The line items add up to CHF 0.05 less than the total, so the totals check failed.",
    note: "Rounding to 5 Rappen, which is legal in CH. Everything else matches and they have been our event venue since 2017. OK to override and pay?" },
  { id: "inv-010", vendor: "DataForge GmbH", number: "DF-0042", cur: "EUR", total: 18900.0, chf: 17766.0, kind: "block", evidence: "vendor",
    tag: "Blocked: unknown vendor", tagRed: true, sent: "09:31", due: "9 Dec", dueNote: "due in 5 days",
    verdictNote: "Blocked by Saif, needs your sign-off",
    reason: "Supplier not in the vendor master and no PO. Short 7-day term and a high amount.",
    note: "Lena B. in IT says this is the data migration work. There is no PO and no onboarding, so I blocked it and started onboarding. She wants it paid by Friday." },
];

export interface Outcome {
  list: string;
  stamp: string;
  ink: string;
  done: string;
}

export const OUTCOMES: Record<ApprovalAct, Outcome> = {
  block: { list: "Block approved", stamp: "Blocked", ink: "#b42318", done: "Blocked for good. Saif gets your sign-off, the supplier gets nothing, and the decision is in the audit log with the evidence." },
  keep: { list: "Kept blocked", stamp: "Blocked", ink: "#b42318", done: "The override is refused and the invoice stays blocked. Saif sees your reason and will ask the hotel for a corrected invoice." },
  release: { list: "Released", stamp: "Released", ink: "#166534", done: "Released for the 14:00 payment run today. Saif is notified, and the override is logged with your name and reason." },
  ask: { list: "Waiting for Saif", stamp: "Sent to Saif", ink: "#000000", done: "Saif gets your question by email and in the inbox. The item stays here, marked \"Waiting for Saif\", and nothing is paid until you decide." },
};

export const IBAN_FILE = ["CH21", "0900", "0000", "1520", "4441", "0"];
export const IBAN_INV = ["CH56", "0483", "5012", "3456", "7800", "9"];

export type SheetKind = "release" | "keep" | "ask";

export interface SheetSpec {
  title: string;
  body: string;
  warn: boolean;
  warnText: string;
  label: string;
  placeholder: string;
  submit: string;
  red: boolean;
  act: ApprovalAct;
}

export function sheetFor(kind: SheetKind, x: ApprovalItem, amount: string): SheetSpec {
  const iban = x.evidence === "iban";
  switch (kind) {
    case "release":
      return {
        title: `Release ${x.cur} ${amount} anyway?`,
        body: iban
          ? "This pays the IBAN from the invoice, which is not the one on file. Only do this after a call-back on the number in the vendor record confirmed it."
          : "This pays a supplier that is not in the vendor master and has no PO.",
        warn: true,
        warnText: "Releasing overrides a failed check. Your name and reason go into the audit log and to the CFO weekly report.",
        label: "Why release it? (required)",
        placeholder: iban ? "e.g. Called +41 22 318 44 10, spoke to C. Martin, new IBAN confirmed" : "e.g. Onboarding finished, PO-88412 raised by IT",
        submit: "Release payment",
        red: true,
        act: "release",
      };
    case "keep":
      return {
        title: "Reject the override?",
        body: "The invoice stays blocked and goes back to Saif with your reason.",
        warn: false,
        warnText: "",
        label: "Reason for Saif (required)",
        placeholder: "e.g. Ask the hotel for a corrected invoice with matching lines",
        submit: "Keep blocked",
        red: true,
        act: "keep",
      };
    case "ask":
      return {
        title: "Ask Saif",
        body: "Nothing is decided yet. The item stays in your list until Saif answers.",
        warn: false,
        warnText: "",
        label: "Your question (required)",
        placeholder: iban ? "e.g. Yes, please do the call-back and tell me who you spoke to" : "e.g. Who approved this work, and is there a quote?",
        submit: "Send to Saif",
        red: false,
        act: "ask",
      };
  }
}
