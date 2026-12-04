/** Mock audit trail for the Audit log screen (Audit.dc.html). */

export type AuditType = "ingested" | "decided" | "released" | "blocked" | "override" | "settings" | "bank";
export type AuditActor = "system" | "saif" | "lea" | "auditor" | "admin";
export type AuditOutcome = "pay" | "review" | "not_pay";
export type AuditTone = AuditOutcome | "neutral" | "mono";

/** [label, value, mono?] */
export type AuditDetail = readonly [string, string, (0 | 1)?];

export interface AuditEvent {
  /** YYYY-MM-DDTHH:mm:ss, Europe/Zurich */
  ts: string;
  type: AuditType;
  actor: AuditActor;
  /** Invoice number shown in "Open invoice …"; null for non-invoice events. */
  inv: string | null;
  /** Invoice id in `src/data/invoices.ts`, for the link. */
  invId?: string;
  outcome?: AuditOutcome;
  text: string;
  model?: string;
  before?: string;
  after?: string;
  beforeTone?: AuditTone;
  afterTone?: AuditTone;
  /** What the input hash is computed from. */
  input: string;
  details: AuditDetail[];
}

export const AUDIT_TYPES: ReadonlyArray<readonly [AuditType, string]> = [
  ["ingested", "Ingested"],
  ["decided", "Decided by model"],
  ["released", "Released"],
  ["blocked", "Blocked"],
  ["override", "Override"],
  ["settings", "Settings changed"],
  ["bank", "Vendor bank change"],
];

export const AUDIT_TYPE_LABEL = Object.fromEntries(AUDIT_TYPES) as Record<AuditType, string>;

export const AUDIT_ACTORS: Record<AuditActor, string> = {
  system: "System / Apertus",
  saif: "Saif K.",
  lea: "Lea M. (AP lead)",
  auditor: "Auditor",
  admin: "Admin",
};

export const AUDIT_DEFAULT_FROM = "2026-12-03";
export const AUDIT_DEFAULT_TO = "2026-12-04";

const M = (latency: string) => `apertus-70b-instruct · prompt v3 · ${latency} s`;

export const AUDIT_EVENTS: AuditEvent[] = [
  { ts: "2026-12-03T14:05:12", type: "ingested", actor: "system", inv: "88412", invId: "inv-011", text: "Ingested 88412 from Hotel Les Trois Rois", input: "troisrois_88412.pdf",
    details: [["File", "troisrois_88412.pdf", 1], ["Source", "PDF via AP mailbox"], ["Language", "French"], ["OCR confidence", "0.97"]] },
  { ts: "2026-12-03T14:05:16", type: "decided", actor: "system", inv: "88412", invId: "inv-011", outcome: "not_pay", text: "Apertus decided Don’t pay for 88412: line sum CHF 0.05 off the total", model: M("3.6"), input: "inv-011.extracted.json",
    details: [["Failed check", "Totals add up"], ["Lines", "CHF 3'120.75"], ["Total on invoice", "CHF 3'120.80"], ["Lowest confidence", "0.91"]] },
  { ts: "2026-12-03T15:20:44", type: "override", actor: "lea", inv: "88412", invId: "inv-011", outcome: "pay", text: "Lea M. overrode 88412 to Pay — reason: rounding to 5 Rappen is legal", before: "Don’t pay", after: "Pay", beforeTone: "not_pay", afterTone: "pay", input: "override-88412",
    details: [["Reason", "Rounding to 5 Rappen is legal in CH. Difference CHF 0.05."], ["Requested by", "Saif K."], ["Second approver", "Lea M. (AP lead)"]] },
  { ts: "2026-12-03T16:44:02", type: "ingested", actor: "system", inv: "22871", invId: "inv-008", text: "Ingested 22871 from Imprimerie Vaudoise SA", input: "imprimerie_22871.pdf",
    details: [["File", "imprimerie_22871.pdf", 1], ["Source", "PDF upload by Saif K."], ["Language", "French"], ["OCR confidence", "0.96"]] },
  { ts: "2026-12-03T16:44:08", type: "decided", actor: "system", inv: "22871", invId: "inv-008", outcome: "not_pay", text: "Apertus decided Don’t pay for 22871: total doesn’t match line items, text layer edited", model: M("5.8"), input: "inv-008.extracted.json",
    details: [["Failed check", "Document not altered"], ["Total on page 1", "CHF 6'215.00"], ["Sum of lines", "CHF 5'215.00"], ["PDF metadata", "Modified 29.11.2026, created 27.11.2026"]] },
  { ts: "2026-12-03T17:02:31", type: "blocked", actor: "saif", inv: "22871", invId: "inv-008", text: "Saif K. blocked 22871 and sent to AP lead", before: "Open", after: "Blocked", beforeTone: "neutral", afterTone: "not_pay", input: "block-22871",
    details: [["Note", "Looks edited. Please call Imprimerie Vaudoise on the number in the vendor record."], ["Assigned to", "Lea M. (AP lead)"]] },
  { ts: "2026-12-03T17:30:00", type: "settings", actor: "admin", inv: null, text: "Settings: threshold 0.80 → 0.85 by Admin", before: "0.80", after: "0.85", beforeTone: "mono", afterTone: "mono", input: "settings.review_threshold",
    details: [["Setting", "Confidence below which a human reviews", 0], ["Applies to", "All vendors, from 4 Dec 2026 00:00"], ["Change ticket", "CHG-1187", 1]] },
  { ts: "2026-12-03T17:45:10", type: "settings", actor: "auditor", inv: null, text: "Auditor set log retention to 10 years", before: "7 years", after: "10 years", beforeTone: "neutral", afterTone: "neutral", input: "settings.retention",
    details: [["Basis", "OR Art. 958f, 10-year retention of accounting records"], ["Scope", "Audit log and source documents"]] },
  { ts: "2026-12-04T07:58:10", type: "ingested", actor: "system", inv: "INV-55021", invId: "inv-004", text: "Ingested INV-55021 from Nordic Cloud Ltd", input: "nordic_INV-55021.pdf",
    details: [["File", "nordic_INV-55021.pdf", 1], ["Source", "PDF via AP mailbox"], ["Language", "English"], ["OCR confidence", "0.99"]] },
  { ts: "2026-12-04T07:58:13", type: "decided", actor: "system", inv: "INV-55021", invId: "inv-004", outcome: "pay", text: "Apertus decided Pay for INV-55021: recurring invoice matches the contract", model: M("2.4"), input: "inv-004.extracted.json",
    details: [["Checks", "All 6 passed"], ["Amount", "EUR 2'150.00, same as last 5 months"], ["Lowest confidence", "0.95"]] },
  { ts: "2026-12-04T08:15:03", type: "ingested", actor: "system", inv: "F-7781", invId: "inv-002", text: "Ingested F-7781 from Bureau Lemaire SA", input: "lemaire_F-7781.pdf",
    details: [["File", "lemaire_F-7781.pdf", 1], ["Source", "PDF via AP mailbox"], ["Language", "French"], ["OCR confidence", "0.97"]] },
  { ts: "2026-12-04T08:15:07", type: "decided", actor: "system", inv: "F-7781", invId: "inv-002", outcome: "not_pay", text: "Apertus decided Don’t pay for F-7781: IBAN mismatch", model: M("4.1"), input: "inv-002.extracted.json",
    details: [["Failed check", "IBAN matches vendor"], ["IBAN on invoice", "CH56 …8009", 1], ["IBAN on file", "CH21 …4410", 1], ["Advice", "Call the supplier on the number in the vendor record."]] },
  { ts: "2026-12-04T08:20:21", type: "decided", actor: "system", inv: "FT 2026/118", invId: "inv-003", outcome: "not_pay", text: "Apertus decided Don’t pay for FT 2026/118: already paid as P-55120", model: M("3.3"), input: "inv-003.extracted.json",
    details: [["Failed check", "Not paid before"], ["Earlier payment", "P-55120, 12 Nov 2026, CHF 980.00"], ["Lowest confidence", "0.88"]] },
  { ts: "2026-12-04T08:52:40", type: "bank", actor: "saif", inv: "F-7781", invId: "inv-002", text: "Bank change for Bureau Lemaire SA (V-0377) requested by email, held until callback", before: "CH21 …4410", after: "CH56 …8009 (not applied)", beforeTone: "mono", afterTone: "mono", input: "vendor.V-0377.iban",
    details: [["Vendor", "Bureau Lemaire SA, V-0377"], ["Requested via", "Email from billing@lemaire-sa.ch"], ["Status", "Held: needs callback on +41 22 310 44 10"]] },
  { ts: "2026-12-04T09:02:48", type: "decided", actor: "system", inv: "R-559", invId: "inv-007", outcome: "review", text: "Apertus asked for review on R-559: total and due date read below 0.85", model: M("6.3"), input: "inv-007.extracted.json",
    details: [["Checks", "All 6 passed"], ["Low confidence", "Total 0.79, due date 0.71"], ["Threshold", "0.85"]] },
  { ts: "2026-12-04T09:05:33", type: "released", actor: "saif", inv: "INV-55021", invId: "inv-004", text: "Saif K. released INV-55021 (Nordic Cloud Ltd), EUR 2'150.00", before: "Open", after: "Released", beforeTone: "neutral", afterTone: "pay", input: "release-INV-55021",
    details: [["Payment run", "PR-2026-12-04, 14:00", 1], ["Amount", "EUR 2'150.00 (CHF 2'021.00 at 0.94)"], ["Stamp", "Released 09:05 · Saif K."]] },
  { ts: "2026-12-04T09:25:44", type: "decided", actor: "system", inv: "DF-0042", invId: "inv-010", outcome: "not_pay", text: "Apertus decided Don’t pay for DF-0042: supplier not in vendor master", model: M("3.9"), input: "inv-010.extracted.json",
    details: [["Failed check", "Vendor in master data"], ["Amount", "EUR 18'900.00, no PO"], ["Payment term", "7 days"]] },
  { ts: "2026-12-04T09:31:09", type: "ingested", actor: "system", inv: "4471", invId: "inv-012", text: "Ingested 4471 from Bürobedarf Meier AG", input: "meier_4471.pdf",
    details: [["File", "meier_4471.pdf", 1], ["Source", "PDF via AP mailbox"], ["Language", "German"], ["OCR confidence", "0.99"]] },
];

/** Deterministic mock digest (stands in for SHA-256 in this prototype). 64 hex chars. */
export function mockHex(s: string, seed: number): string {
  let out = "";
  for (let r = 0; r < 8; r++) {
    let h = (2166136261 ^ Math.imul(seed, 16777619) ^ Math.imul(r, 374761393)) >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    out += ("00000000" + h.toString(16)).slice(-8);
  }
  return out;
}

export interface ChainedEvent extends AuditEvent {
  id: string;
  seq: string;
  inputFull: string;
  hash: string;
  prev: string;
}

/** Hash every entry and chain it to the one before (entry no. from #1041). */
export function chainEvents(events: AuditEvent[]): ChainedEvent[] {
  let prev = "0".repeat(64);
  return events.map((ev, i) => {
    const inputFull = mockHex(ev.input, 7);
    const body = [ev.ts, ev.type, ev.actor, ev.text, inputFull, prev].join("|");
    const hash = mockHex(body, 13);
    const out: ChainedEvent = { ...ev, id: `e-${i + 1}`, seq: `#${1041 + i}`, inputFull, hash, prev };
    prev = hash;
    return out;
  });
}

export const shortHash = (h: string) => `sha256:${h.slice(0, 8)}…${h.slice(-4)}`;
