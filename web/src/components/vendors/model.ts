import { INVOICES } from "@/data/invoices";
import { BANK_CHANGE_VID, VENDORS, type VendorEntry, type VendorRecord } from "@/data/vendors";
import type { CheckKey, Invoice } from "@/lib/types";
import type { Tone } from "./ui";

export type Req = "pending" | "verified" | "rejected";
export type Filter = "all" | "risk" | "bank" | "unknown";
export type Tab = "overview" | "bank" | "pos" | "invoices";

export const RISK: Partial<Record<CheckKey, string>> = {
  iban: "IBAN mismatch",
  duplicate: "Duplicate invoice",
  po: "Over PO",
  tamper: "Edited PDF",
  vendor: "Unknown vendor",
};

export interface Flag {
  label: string;
  tone: Tone;
  red: boolean;
  amber: boolean;
}

export interface Enriched {
  m: VendorEntry;
  mine: Invoice[];
  flags: Flag[];
  risk: boolean;
  count: number;
}

const isOpen = (x: Invoice) => x.status === "open" || x.status === "blocked";

export function enrich(reqOpen: boolean): Enriched[] {
  return VENDORS.map((m) => {
    const mine = INVOICES.filter((x) => (m.vid ? x.vid === m.vid : x.vendor === m.name));
    const flagged = mine.filter((x) => x.decision === "not_pay" && isOpen(x));
    const flags: Flag[] = flagged
      .filter((x) => x.failed !== "vendor")
      .map((x) => ({ label: RISK[x.failed as CheckKey] ?? "", tone: "red", red: true, amber: false }));
    if (m.vid === BANK_CHANGE_VID && reqOpen) flags.push({ label: "Bank change pending", tone: "amber", red: false, amber: true });
    const count = "unknown" in m ? mine.length : m.n2026.reduce((a, b) => a + b, 0) + mine.filter(isOpen).length;
    return { m, mine, flags, risk: flagged.length > 0, count };
  });
}

export const selKey = (e: Enriched) => e.m.vid || "unknown";
export const isKnown = (m: VendorEntry): m is VendorRecord => !("unknown" in m);

export interface PoView {
  id: string;
  desc: string;
  over: boolean;
  remAbs: string;
  approvedFmt: string;
  usedFmt: string;
  pendFmt: string;
  remFmt: string;
  usedW: string;
  pendW: string;
  overW: string;
  stateLabel: string;
  stateTone: Tone;
  aria: string;
}
