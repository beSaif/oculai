import type { Currency } from "@/lib/types";

/**
 * Sample invoices for the Pay plan and the Overview calendar, as in the guided-demo
 * replica (`index.html`). The real data sets carry due dates before December 2026,
 * so they cannot fill a December plan; these do.
 */
export interface PlanInvoice {
  id: string;
  /** Vendor */
  v: string;
  /** Invoice number */
  no: string;
  due: string;
  cur: Currency;
  amt: number;
  /** What the checks said. */
  d: "pay" | "review" | "stop";
  why: string;
}

export const PLAN_INVOICES: readonly PlanInvoice[] = [
  { id: "inv-012", v: "Bürobedarf Meier AG", no: "4471", due: "2026-12-31", cur: "CHF", amt: 412.3, d: "pay", why: "6 of 6 checks pass" },
  { id: "inv-010", v: "DataForge GmbH", no: "DF-0042", due: "2026-12-09", cur: "EUR", amt: 18900, d: "stop", why: "Unknown vendor, no PO" },
  { id: "inv-009", v: "CleanTeam Basel GmbH", no: "CT-11-2026", due: "2026-12-15", cur: "CHF", amt: 2160, d: "pay", why: "6 of 6 checks pass" },
  { id: "inv-007", v: "Garage Rossi SA", no: "R-559", due: "2026-12-29", cur: "CHF", amt: 742.5, d: "review", why: "Total read below 0.85" },
  { id: "inv-006", v: "Swisscom (Schweiz) AG", no: "7310-2211-48", due: "2026-12-30", cur: "CHF", amt: 1289.4, d: "pay", why: "All checks pass" },
  { id: "inv-005", v: "Alpenfrisch GmbH", no: "2026-3307", due: "2026-12-10", cur: "CHF", amt: 3540, d: "stop", why: "18% over the PO" },
  { id: "inv-003", v: "Tipografia Ticino Sagl", no: "FT 2026/118", due: "2026-12-03", cur: "CHF", amt: 980, d: "stop", why: "Already paid on 12 Nov" },
  { id: "inv-002", v: "Bureau Lemaire SA", no: "F-7781", due: "2026-12-05", cur: "CHF", amt: 12400, d: "stop", why: "IBAN differs from vendor record" },
  { id: "inv-001", v: "Müller Elektro AG", no: "RE-2026-0412", due: "2026-12-20", cur: "CHF", amt: 4872.35, d: "pay", why: "6 of 6 checks pass" },
  { id: "inv-004", v: "Nordic Cloud Ltd", no: "INV-55021", due: "2026-12-31", cur: "EUR", amt: 2150, d: "pay", why: "All checks pass" },
  { id: "inv-008", v: "Imprimerie Vaudoise SA", no: "22871", due: "2026-12-27", cur: "CHF", amt: 6215, d: "stop", why: "PDF edited after it was issued" },
  { id: "inv-011", v: "Hotel Les Trois Rois", no: "88412", due: "2026-12-22", cur: "CHF", amt: 3120.8, d: "pay", why: "Total off by CHF 0.05, inside tolerance" },
];

export const PLAN_HOLIDAYS: ReadonlySet<string> = new Set(["2026-12-25", "2027-01-01"]);

/** The weeks the plan fills, each with its own budget. */
export const PLAN_WEEKS: ReadonlyArray<{ start: string; label: string }> = [
  { start: "2026-12-07", label: "7–11 Dec" },
  { start: "2026-12-14", label: "14–18 Dec" },
  { start: "2026-12-21", label: "21–24 Dec" },
  { start: "2026-12-28", label: "28–31 Dec" },
];

export const PLAN_DEFAULTS = {
  monthly: 15000,
  weekly: [2500, 5000, 3500, 4000],
  /** % weight of the due date; the amount gets the rest. */
  wDue: 70,
  /** Reminder, business days before the pay day. */
  lead: 2,
};
