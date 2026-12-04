import type { CheckKey } from "@/lib/types";

/** Short reason shown in "CHF at risk", by failed check (Main.dc.html). */
export const RISK_REASON: Partial<Record<CheckKey, string>> = {
  iban: "Possible fraud: IBAN changed",
  duplicate: "Duplicate: already paid",
  po: "Over the PO by 18%",
  vendor: "Unknown vendor, no PO",
  tamper: "Tampered document",
};

export interface DayVolume {
  label: string;
  long: string;
  pay: number;
  not: number;
  rev: number;
}

/** Invoices processed per day, last 7 days. */
export const WEEK: DayVolume[] = [
  { label: "Sat", long: "Sat 28 Nov", pay: 3, not: 0, rev: 0 },
  { label: "Sun", long: "Sun 29 Nov", pay: 0, not: 0, rev: 0 },
  { label: "Mon", long: "Mon 30 Nov", pay: 22, not: 3, rev: 2 },
  { label: "Tue", long: "Tue 1 Dec", pay: 18, not: 2, rev: 3 },
  { label: "Wed", long: "Wed 2 Dec", pay: 25, not: 4, rev: 1 },
  { label: "Thu", long: "Thu 3 Dec", pay: 20, not: 3, rev: 2 },
  { label: "Today", long: "Fri 4 Dec", pay: 5, not: 4, rev: 1 },
];

export interface PipelineStage {
  name: string;
  model: string;
  time: string;
}

export const STAGES: PipelineStage[] = [
  { name: "OCR", model: "PP-OCRv6", time: "2.1 s" },
  { name: "Extract", model: "Apertus 8B", time: "2.6 s" },
  { name: "Checks", model: "6 checks", time: "0.3 s" },
  { name: "Decide", model: "Apertus 70B", time: "1.2 s" },
];

export const PIPELINE_STATS: ReadonlyArray<readonly [string, string]> = [
  ["Median", "6.2 s"],
  ["Errors", "0"],
  ["Read today", "10"],
  ["Sent off-site", "None"],
];

export type ActivityKind = "read" | "block" | "release" | "override";

export interface ActivityItem {
  kind: ActivityKind;
  what: string;
  who: string;
  target: string;
  reason?: string;
  when: string;
}

export const ACTIVITY: ActivityItem[] = [
  { kind: "read", what: "Checked", who: "by machine", target: "Bürobedarf Meier AG · 4471 · Pay", when: "09:31" },
  { kind: "block", what: "Flagged", who: "by machine", target: "DataForge GmbH · DF-0042 · unknown vendor", when: "09:25" },
  { kind: "release", what: "Released", who: "by you", target: "Nordic Cloud Ltd · INV-55021 · EUR 2'150.00", when: "08:05" },
  {
    kind: "block",
    what: "Block confirmed",
    who: "by Lea M.",
    target: "Imprimerie Vaudoise SA · 22871",
    reason: "Supplier never sent it. Reported to IT.",
    when: "Yesterday 17:20",
  },
  { kind: "block", what: "Blocked", who: "by you", target: "Imprimerie Vaudoise SA · 22871 · to AP lead", when: "Yesterday 16:52" },
  {
    kind: "override",
    what: "Override",
    who: "by Lea M.",
    target: "Hotel Les Trois Rois · 88412 · Don't pay → Pay",
    reason: "5 Rappen rounding. Legal in CH.",
    when: "Yesterday 14:20",
  },
];
