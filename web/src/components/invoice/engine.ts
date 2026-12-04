import type { InvoiceDetail } from "@/data/invoice-detail";
import { INVOICES } from "@/data/invoices";
import { chf, dayMonth, dmy, fmt } from "@/lib/format";
import type { CheckKey, Invoice } from "@/lib/types";
import { amounts, detailOf, money, r2, short, type Amounts } from "./logic";

/**
 * The deterministic part of the system. Takes what the model read (the invoice and its
 * detail) plus what a person changed, and returns the fields, the checks, the outcome,
 * a one-line reason and the three risks. Pure: the inbox and the review screen both
 * call it, so an edit on one shows up on the other.
 */

/* ---------- fields ---------- */

export type FieldKey =
  | "vendor_name"
  | "vat_id"
  | "invoice_number"
  | "invoice_date"
  | "due_date"
  | "po_number"
  | "iban"
  | "currency"
  | "net_amount"
  | "vat_amount"
  | "total_amount";

export type FieldKind = "text" | "date" | "amount" | "iban" | "currency";

export const FIELD_DEFS: ReadonlyArray<readonly [FieldKey, string, FieldKind]> = [
  ["vendor_name", "Vendor", "text"],
  ["vat_id", "VAT number", "text"],
  ["invoice_number", "Invoice number", "text"],
  ["invoice_date", "Invoice date", "date"],
  ["due_date", "Due date", "date"],
  ["po_number", "PO number", "text"],
  ["iban", "IBAN", "iban"],
  ["currency", "Currency", "currency"],
  ["net_amount", "Net", "amount"],
  ["vat_amount", "VAT", "amount"],
  ["total_amount", "Total", "amount"],
];

export const FIELD_LABEL = Object.fromEntries(FIELD_DEFS.map(([k, l]) => [k, l])) as Record<FieldKey, string>;
export const FIELD_KIND = Object.fromEntries(FIELD_DEFS.map(([k, , t]) => [k, t])) as Record<FieldKey, FieldKind>;

/** A person's change to one field. `confirm` keeps the value and vouches for it. */
export interface FieldEdit {
  v: string;
  kind: "edit" | "confirm";
  t: string;
  by: string;
}
export type Edits = Partial<Record<FieldKey, FieldEdit>>;

export interface Field {
  k: FieldKey;
  label: string;
  kind: FieldKind;
  /** Effective value (what the person set, else what was read). */
  v: string;
  /** What the model read. */
  read: string;
  /** Confidence: 1 once a person vouched for it. */
  c: number;
  /** Confidence the model gave. */
  c0: number;
  human: boolean;
  edit: FieldEdit | null;
}

/** Below this a field needs a person. */
export const LOW = 0.85;

const OFF: Record<FieldKey, number> = {
  vendor_name: 0.05,
  vat_id: 0.03,
  invoice_number: 0.04,
  invoice_date: 0.03,
  due_date: 0.02,
  po_number: 0.02,
  iban: 0,
  currency: 0.06,
  net_amount: 0.01,
  vat_amount: 0.01,
  total_amount: 0.03,
};

function readValues(inv: Invoice, d: InvoiceDetail, am: Amounts): Record<FieldKey, string> {
  return {
    vendor_name: inv.vendor,
    vat_id: d.vat,
    invoice_number: inv.number,
    invoice_date: dmy(inv.date),
    due_date: dmy(inv.due),
    po_number: inv.po,
    iban: d.iban,
    currency: inv.cur,
    net_amount: fmt(am.net),
    vat_amount: fmt(am.vat),
    total_amount: fmt(inv.total),
  };
}

function readConfidence(inv: Invoice, d: InvoiceDetail): Record<FieldKey, number> {
  const base = Math.max(inv.minConf, 0.86);
  const low = d.low || {};
  const lowest = Object.keys(low).length ? null : "iban";
  const c = {} as Record<FieldKey, number>;
  (Object.keys(OFF) as FieldKey[]).forEach((k) => {
    const lk = low[k];
    c[k] = lk != null ? lk : k === lowest ? inv.minConf : Math.min(0.99, r2(base + OFF[k]));
  });
  return c;
}

/* ---------- parsing and validation ---------- */

/** "12'400.00", "−1'250.00", "1 250,50" → number, or NaN. */
export function parseAmount(s: string): number {
  const t = s.trim().replace(/[−–]/g, "-").replace(/['’\s]/g, "");
  const n = /,\d{1,2}$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  return /^-?\d+(\.\d+)?$/.test(n) ? parseFloat(n) : NaN;
}

/** "20.12.2026" → "2026-12-20", or null. */
export function parseDate(s: string): string | null {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s.trim());
  if (!m) return null;
  const [d, mo, y] = [+m[1], +m[2], +m[3]];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Checks a value a person typed. Returns the value to store, or an error to show. */
export function validate(kind: FieldKind, raw: string): { ok: true; v: string } | { ok: false; err: string } {
  const s = raw.trim();
  if (!s) return { ok: false, err: "Enter a value, or cancel to keep what was read." };
  if (kind === "amount") {
    const n = parseAmount(s);
    return isFinite(n) ? { ok: true, v: fmt(n) } : { ok: false, err: "Enter an amount, for example 742.50 or −1'250.00." };
  }
  if (kind === "date")
    return parseDate(s) ? { ok: true, v: dmy(parseDate(s)!) } : { ok: false, err: "Enter the date as dd.mm.yyyy, for example 29.12.2026." };
  if (kind === "currency") {
    const c = s.toUpperCase();
    return c === "CHF" || c === "EUR" ? { ok: true, v: c } : { ok: false, err: "Enter CHF or EUR." };
  }
  if (kind === "iban") {
    const n = ibanNorm(s);
    if (!/^[A-Z]{2}[0-9A-Z]{13,32}$/.test(n)) return { ok: false, err: "An IBAN is 2 letters, then 15 to 34 letters and digits." };
    return { ok: true, v: ibanGroup(n) };
  }
  return { ok: true, v: s };
}

/* ---------- IBAN (#8) ---------- */

export const ibanNorm = (s: string) => s.replace(/\s+/g, "").toUpperCase();
export const ibanGroup = (s: string) => ibanNorm(s).replace(/(.{4})(?=.)/g, "$1 ");

/** ISO 13616 check: move the first 4 characters to the end, letters to numbers, mod 97 = 1. */
export function ibanValid(s: string): boolean {
  const n = ibanNorm(s);
  if (!/^[A-Z]{2}\d{2}[0-9A-Z]+$/.test(n)) return false;
  const r = n.slice(4) + n.slice(0, 4);
  let m = 0;
  for (const ch of r) {
    const v = ch >= "A" ? String(ch.charCodeAt(0) - 55) : ch;
    for (const dgt of v) m = (m * 10 + +dgt) % 97;
  }
  return m === 1;
}

/** "O→0, I→1": each lookalike swap once. */
export function swapText(fix: IbanFix, sep = "→"): string {
  return [...new Set(fix.swaps.map((x) => `${x.from}${sep}${x.to}`))].join(", ");
}

/** Letters OCR confuses with digits. Swiss and Liechtenstein IBANs are digits after the country code. */
const LOOKALIKE: Record<string, string> = { O: "0", Q: "0", D: "0", I: "1", L: "1", S: "5", B: "8", Z: "2", G: "6" };

export interface IbanFix {
  read: string;
  fixed: string;
  /** Positions (in the grouped string) that changed, with what they were. */
  swaps: { from: string; to: string }[];
}

/**
 * A read IBAN that only differs from the vendor record by OCR lookalikes (O→0, I→1…).
 * Proposed only when the repaired IBAN passes mod-97 AND is exactly the one on file:
 * we never "repair" towards an account we don't already pay.
 */
export function ibanRepair(read: string, record: string | undefined): IbanFix | null {
  if (!record) return null;
  const r = ibanNorm(read);
  const rec = ibanNorm(record);
  if (r === rec || r.length !== rec.length) return null;
  if (!/^(CH|LI)/.test(r)) return null;
  const swaps: IbanFix["swaps"] = [];
  let fixed = r.slice(0, 2);
  for (const ch of r.slice(2)) {
    const to = /[A-Z]/.test(ch) ? LOOKALIKE[ch] : undefined;
    if (to) swaps.push({ from: ch, to });
    fixed += to ?? ch;
  }
  if (!swaps.length || fixed !== rec || !ibanValid(fixed)) return null;
  return { read: ibanGroup(r), fixed: ibanGroup(fixed), swaps };
}

/* ---------- checks ---------- */

export type CheckState = "pass" | "fail" | "skip";
export interface Check {
  key: CheckKey;
  label: string;
  st: CheckState;
  detail: string;
}

/* ---------- outcome ---------- */

/** What the reviewer sees. `fixed` (Payable after fix) only exists once a person changed something. */
export type Outcome = "pay" | "fixed" | "not_pay" | "credit";

export const OUTCOME: Record<Outcome, { word: string; ink: string; bg: string; border: string }> = {
  pay: { word: "Pay", ink: "#166534", bg: "#f0fdf4", border: "#bbf7d0" },
  fixed: { word: "Payable after fix", ink: "#1d4ed8", bg: "#eff6ff", border: "#bfdbfe" },
  not_pay: { word: "Don’t pay", ink: "#b42318", bg: "#fef3f2", border: "#fecdca" },
  credit: { word: "Credit · offset", ink: "#6b21a8", bg: "#faf5ff", border: "#e9d5ff" },
};

/* ---------- risk (#3) ---------- */

export interface Risk {
  /** R1, model risk, 0..100: the model's mapping of text to fields may be wrong. */
  model: number;
  /** R2, OCR risk, 0..100: the weakest field may be misread. */
  ocr: number;
  /** R3, loss, 0..100: how much money a wrong call puts at stake. */
  loss: number;
  /** Decision confidence, 0..100. */
  score: number;
  /** Field the OCR risk comes from. */
  weakest: Field | null;
  exposureChf: number;
}

/** CHF at which R3 reaches 100. */
const LOSS_CAP = 25000;

export function riskBand(score: number): { label: string; ink: string } {
  return score >= 90 ? { label: "High", ink: "#166534" } : score >= 75 ? { label: "Medium", ink: "#b45309" } : { label: "Low", ink: "#b42318" };
}

/** Colour for one risk value (higher = worse). */
export function riskInk(r: number): string {
  return r >= 25 ? "#b42318" : r >= 10 ? "#b45309" : "#525252";
}

/* ---------- evaluate ---------- */

export interface Eval {
  fields: Field[];
  byKey: Record<FieldKey, Field>;
  total: number;
  dueIso: string;
  am: Amounts;
  checks: Check[];
  /** Fields below 0.85 that nobody has vouched for. */
  low: Field[];
  ibanFix: IbanFix | null;
  /** A person edited or confirmed at least one field. */
  modified: boolean;
  outcome: Outcome;
  /** One plain sentence: why this outcome. */
  reason: string;
  /** Short text for the inbox Issue column. */
  short: string;
  /** The check (or field) the reason is about, to jump to. */
  focus: FieldKey | null;
  risk: Risk;
  /** For credit notes: open invoices of the same vendor it can be set against. */
  offset: Invoice[];
}

const FIELD_OF: Record<CheckKey, FieldKey> = {
  iban: "iban",
  duplicate: "invoice_number",
  po: "total_amount",
  tamper: "total_amount",
  vendor: "vendor_name",
  totals: "total_amount",
};

export function evaluate(inv: Invoice, edits: Edits = {}): Eval {
  const d = detailOf(inv);
  const am = amounts(inv, d);
  const read = readValues(inv, d, am);
  const conf = readConfidence(inv, d);

  const fields: Field[] = FIELD_DEFS.map(([k, label, kind]) => {
    const e = edits[k] ?? null;
    return { k, label, kind, v: e ? e.v : read[k], read: read[k], c: e ? 1 : conf[k], c0: conf[k], human: !!e, edit: e };
  });
  const byKey = Object.fromEntries(fields.map((f) => [f.k, f])) as Record<FieldKey, Field>;
  const modified = fields.some((f) => f.human);

  const totalN = parseAmount(byKey.total_amount.v);
  const total = isFinite(totalN) ? totalN : inv.total;
  const dueIso = parseDate(byKey.due_date.v) ?? inv.due;
  const credit = total < 0;
  const m = (n: number) => money(inv, n);

  /* checks: vendor, duplicate and tamper come from records and the file, so no edit changes them */
  const f = inv.failed;
  const checks: Check[] = [];
  checks.push({
    key: "vendor",
    label: "Vendor in master data",
    st: inv.vid ? "pass" : "fail",
    detail: inv.vid ? `Matched ${inv.vid} by name and VAT number` : `No supplier with this name or VAT number (${d.vat})`,
  });

  const record = d.rec ?? d.iban;
  const ibanNow = byKey.iban.v;
  const ibanFix = inv.vid ? ibanRepair(ibanNow, record) : null;
  let iban: Check;
  if (!inv.vid) iban = { key: "iban", label: "IBAN matches vendor record", st: "skip", detail: "Not run: no vendor record to compare against" };
  else if (ibanNorm(ibanNow) === ibanNorm(record)) {
    // Typing the record IBAN over a different printed one must not hide a bank change.
    const printed = d.printed?.iban ?? d.iban;
    const readFix = ibanRepair(byKey.iban.read, record);
    const honest = ibanNorm(printed) === ibanNorm(record) || !!readFix;
    iban = honest
      ? {
          key: "iban",
          label: "IBAN matches vendor record",
          st: "pass",
          detail: byKey.iban.human && readFix ? `Corrected OCR misread, same IBAN as on file for ${inv.vid}` : `Same IBAN as on file for ${inv.vid}`,
        }
      : {
          key: "iban",
          label: "IBAN matches vendor record",
          st: "fail",
          detail: `You entered the IBAN on file, but the invoice prints ${short(printed)}. Pay only after a call-back on the number on file.`,
        };
  } else if (ibanFix)
    iban = {
      key: "iban",
      label: "IBAN matches vendor record",
      st: "fail",
      detail: `Read as ${ibanFix.read}. Swapping ${swapText(ibanFix)} gives ${ibanFix.fixed}: a valid IBAN, and the one on file`,
    };
  else
    iban = {
      key: "iban",
      label: "IBAN matches vendor record",
      st: "fail",
      detail: `Invoice ${short(ibanNow)}, on file ${short(record)}`,
    };
  checks.push(iban);

  checks.push({
    key: "duplicate",
    label: "Not paid before",
    st: f === "duplicate" ? "fail" : "pass",
    detail:
      f === "duplicate" && d.prev
        ? `Paid ${dayMonth(d.prev.paid)} as ${d.prev.pid}, same number and amount`
        : `No earlier invoice ${inv.number} or same amount in 12 months`,
  });

  const poAmt = d.poAmt ?? 0;
  const poLeft = poAmt - (d.poUsed ?? 0);
  let po: Check;
  if (credit) po = { key: "po", label: "Within purchase order", st: "pass", detail: `Credit note: gives ${m(-total)} back on ${inv.po}` };
  else if (inv.po === "—")
    po = inv.vid
      ? { key: "po", label: "Within purchase order", st: "pass", detail: `${d.poNote}. Within 5% of the 6-month average (${m(d.avg ?? 0)})` }
      : { key: "po", label: "Within purchase order", st: "fail", detail: "No PO on the invoice and none on file for this supplier" };
  else if (total > poLeft + 0.005)
    po = {
      key: "po",
      label: "Within purchase order",
      st: "fail",
      detail: `${inv.po} approved ${m(poAmt)}, invoiced ${m(total)} (+${Math.round((total / poAmt - 1) * 100)}%)`,
    };
  else po = { key: "po", label: "Within purchase order", st: "pass", detail: `${inv.po} approved ${m(poAmt)}, ${m(poLeft - total)} left after this invoice` };
  checks.push(po);

  const off = r2(total - am.gross);
  checks.push({
    key: "totals",
    label: "Totals add up",
    st: Math.abs(off) > 0.005 ? "fail" : "pass",
    detail:
      Math.abs(off) > 0.005
        ? `Lines + VAT = ${fmt(am.gross)}, total ${fmt(total)} (${fmt(off)} off)`
        : d.rate
          ? `Lines ${fmt(am.net)} + VAT ${fmt(am.vat)} = ${fmt(total)}`
          : `Lines = ${fmt(am.net)}, reverse charge, no VAT`,
  });
  checks.push({
    key: "tamper",
    label: "Document integrity",
    st: f === "tamper" ? "fail" : "pass",
    detail:
      f === "tamper"
        ? "Text layer edited after creation, total in a different font"
        : inv.source === "PDF"
          ? "No edits after creation, one producer, fonts consistent"
          : "No signs of editing in the image",
  });

  /* outcome */
  // A check the AP lead already overrode (inv-011's rounding) stays overridden after edits.
  const overridden = inv.decision === "pay" ? f : null;
  // The most serious finding leads the reason: a tampered file outranks the totals it broke.
  const RANK: CheckKey[] = ["tamper", "duplicate", "iban", "vendor", "po", "totals"];
  const failing = checks.filter((c) => c.st === "fail" && c.key !== overridden).sort((a, b) => RANK.indexOf(a.key) - RANK.indexOf(b.key));
  const low = fields.filter((x) => x.c < LOW);
  let outcome: Outcome;
  if (credit) outcome = "credit";
  else if (!modified) outcome = inv.decision === "pay" ? "pay" : "not_pay";
  else outcome = failing.length || low.length ? "not_pay" : "fixed";

  /* reason, one sentence */
  let reason: string;
  let shortText: string;
  let focus: FieldKey | null = null;
  const fc = failing[0];
  if (outcome === "credit") {
    reason = `Credit note: it lowers what we owe ${inv.vendor}. Offset it, never pay it out.`;
    shortText = `Credit note · ${m(total)}`;
  } else if (outcome === "fixed") {
    const n = fields.filter((x) => x.human).length;
    reason = `${n === 1 ? "One field" : `${n} fields`} fixed by a person. All checks now pass.`;
    shortText = "Fixed · all checks pass";
  } else if (ibanFix && fc?.key === "iban") {
    reason = `The IBAN looks misread (${swapText(ibanFix, " for ")}). Corrected, it is the IBAN on file.`;
    shortText = "IBAN misread by OCR";
    focus = "iban";
  } else if (fc) {
    focus = FIELD_OF[fc.key];
    const why: Record<CheckKey, () => [string, string]> = {
      iban: () =>
        iban.detail.startsWith("You entered")
          ? ["The printed IBAN is not the one on file. Typing the record IBAN doesn't change what was printed.", "IBAN differs from vendor record"]
          : [`The IBAN on the invoice is not the one on file for ${inv.vendor}.`, "IBAN differs from vendor record"],
      duplicate: () => [d.prev ? `Already paid on ${dayMonth(d.prev.paid)} as ${d.prev.pid}, same number and amount.` : "Already paid.", "Already paid before"],
      po: () =>
        inv.po === "—"
          ? ["No purchase order, and no standing order with this supplier.", "No PO"]
          : [`Total is ${Math.round((total / poAmt - 1) * 100)}% over ${inv.po} (${m(poAmt)}).`, `${Math.round((total / poAmt - 1) * 100)}% over the PO`],
      vendor: () => [`${inv.vendor} is not in our vendor records.`, "Unknown vendor"],
      tamper: () => ["The PDF was edited after it was issued: the total was changed.", "PDF edited after it was issued"],
      totals: () => [`Total doesn't match the line items (${fmt(off)} off).`, `Total off by ${inv.cur} ${fmt(Math.abs(off))}`],
    };
    [reason, shortText] = why[fc.key]();
  } else if (low.length) {
    const names = low.map((x) => x.label.toLowerCase());
    reason = `${names.join(" and ").replace(/^./, (c) => c.toUpperCase())} ${low.length === 1 ? "was" : "were"} read below ${LOW}. Check against the paper.`;
    shortText = `${low[0].label} read below ${LOW}`;
    focus = low[0].k;
  } else {
    reason = inv.failed && inv.decision === "pay" ? inv.reason : `All ${checks.length} checks pass. ${inv.reason.split(". ")[0].replace(/\.$/, "")}.`;
    shortText = inv.failed === "totals" ? "Rounding, overridden" : "All checks pass";
  }

  /* risk */
  const nHuman = fields.filter((x) => x.human).length;
  const machine = fields.filter((x) => !x.human);
  const weakest = machine.length ? machine.reduce((a, b) => (b.c < a.c ? b : a)) : null;
  const R1 = Math.round(100 * (1 - inv.model) * (1 - nHuman / fields.length));
  const R2 = weakest ? Math.round(100 * (1 - weakest.c)) : 0;
  const exposureChf = credit ? 0 : chf({ cur: inv.cur, total });
  const R3 = Math.round(100 * Math.sqrt(Math.min(1, exposureChf / LOSS_CAP)));
  const score = Math.max(0, Math.min(100, Math.round(100 - Math.max(R1, R2) * (0.75 + (0.5 * R3) / 100))));

  const offset = credit ? INVOICES.filter((x) => x.vendor === inv.vendor && x.id !== inv.id && x.total > 0 && x.status === "open") : [];

  return {
    fields,
    byKey,
    total,
    dueIso,
    am,
    checks,
    low,
    ibanFix,
    modified,
    outcome,
    reason,
    short: shortText,
    focus,
    risk: { model: R1, ocr: R2, loss: R3, score, weakest, exposureChf },
    offset,
  };
}
