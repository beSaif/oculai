/** Mock data for the Payment run screen (PaymentRun.dc.html). */
import type { Currency } from "@/lib/types";
import { routes } from "@/lib/routes";

export interface RunRow {
  id: string;
  /** Invoice id in `src/data/invoices.ts`. */
  invId: string;
  vendor: string;
  no: string;
  note: string;
  iban: string;
  /** dd.mm.yyyy, as shown. */
  due: string;
  cur: Currency;
  n: number;
}

/** Already released: always in the run. */
export const RUN_BASE: RunRow[] = [
  { id: "nordic", invId: "inv-004", vendor: "Nordic Cloud Ltd", no: "INV-55021", note: "released 08:05 by Saif K.", iban: "IE29 AIBK 9311 5212 3456 78", due: "31.12.2026", cur: "EUR", n: 2150 },
  { id: "hotel", invId: "inv-011", vendor: "Hotel Les Trois Rois", no: "88412", note: "override approved by Lea M.", iban: "CH72 0023 3233 1100 4567 0", due: "22.12.2026", cur: "CHF", n: 3120.8 },
];

/** Recommended Pay, not released yet. */
export const RUN_WAIT: RunRow[] = [
  { id: "mueller", invId: "inv-001", vendor: "Müller Elektro AG", no: "RE-2026-0412", note: "6 of 6 checks pass", iban: "CH93 0076 2011 6238 5295 7", due: "20.12.2026", cur: "CHF", n: 4872.35 },
  { id: "clean", invId: "inv-009", vendor: "CleanTeam Basel GmbH", no: "CT-11-2026", note: "6 of 6 checks pass", iban: "CH56 0900 0000 4012 7781 3", due: "15.12.2026", cur: "CHF", n: 2160 },
  { id: "swisscom", invId: "inv-006", vendor: "Swisscom (Schweiz) AG", no: "7310-2211-48", note: "4 pages, QR-bill on page 4", iban: "CH38 3000 0001 3001 9017 0", due: "30.12.2026", cur: "CHF", n: 1289.4 },
  { id: "meier", invId: "inv-012", vendor: "Bürobedarf Meier AG", no: "4471", note: "6 of 6 checks pass", iban: "CH17 0076 9016 1103 3402 8", due: "31.12.2026", cur: "CHF", n: 412.3 },
];

export interface HeldRow {
  label: string;
  amount: string;
  why: string;
  link: string;
  href: string;
}

/** Held back: needs a decision in the invoice first. */
export const RUN_HELD: HeldRow[] = [
  { label: "Bureau Lemaire SA · F-7781", amount: "CHF 12'400.00", why: "IBAN differs from vendor record, call pending", link: "Open", href: routes.invoice("inv-002") },
  { label: "DataForge GmbH · DF-0042", amount: "EUR 18'900.00", why: "Not in vendor master, no PO", link: "Open", href: routes.vendors },
  { label: "Imprimerie Vaudoise SA · 22871", amount: "CHF 6'215.00", why: "PDF edited after issue", link: "Evidence", href: routes.evidence("inv-008") },
  { label: "Alpenfrisch GmbH · 2026-3307", amount: "CHF 3'540.00", why: "18% over PO-88054", link: "Compare", href: routes.compare("inv-005") },
  { label: "Tipografia Ticino Sagl · FT 2026/118", amount: "CHF 980.00", why: "Already paid 12 Nov", link: "Compare", href: routes.compare("inv-003") },
  { label: "Garage Rossi SA · R-559", amount: "CHF 742.50", why: "Needs review: total read at 0.79", link: "Open", href: routes.invoice("inv-007") },
];
