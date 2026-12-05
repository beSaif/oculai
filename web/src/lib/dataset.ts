/**
 * The real challenge data: 400 train invoices (answers known) and 200 test invoices
 * (model answers only), plus the company database they are checked against.
 * The JSON is written by `make web-data` (scripts/build_web_data.py).
 *
 * The checks live here, not in the build step, so they re-run when a person corrects a value.
 */
import dbJson from "@/data/generated/db.json";
import testJson from "@/data/generated/test.json";
import trainJson from "@/data/generated/train.json";
import { DUE_SOON_DAYS, FX_EUR_CHF, HIGH_AMOUNT_CHF } from "./constants";
import { days, dmy, fmt } from "./format";
import type { Currency } from "./types";

/* ---------- shapes ---------- */

export type Split = "train" | "test";
export type DataSource = Split;
export type Disposition = "pay" | "not_pay";

/** The extraction schema of the challenge (data/extraction.schema.json). */
export interface Extraction {
  number: string | null;
  issued_on: string | null;
  due_on: string | null;
  currency: Currency | null;
  issuer: {
    name: string | null;
    address: { street: string | null; house_number: string | null; zip: string | null; city: string | null; country: string | null };
    uid: string | null;
  };
  subtotal: number | null;
  total: number | null;
  payment: { iban: string | null; reference: string | null };
}

export type OcrLowBox = readonly [number, number, number, number, number, number, string];

export interface DocDiag {
  scan: boolean;
  ocrMin: number | null;
  ocrLow: number;
  ocrRot: boolean;
  ocrLowBoxes?: readonly OcrLowBox[];
  vatSum: number | null;
  vatOk: boolean | null;
  vatLines: ReadonlyArray<readonly [number | null, number | null, number | null]>;
  qrPresent: boolean;
  qrDiff: readonly string[];
  guard: readonly string[];
  parseOk: boolean;
}

export interface DocRecord {
  id: string;
  pages: number;
  model: Extraction;
  modelDisp: Disposition;
  /** Ground truth, train set only. */
  truth?: Extraction;
  truthDisp?: Disposition;
  /** Deterministic pipeline telemetry from scripts/build_web_data.py. */
  diag?: DocDiag;
}

export interface Vendor {
  vendor_key: number;
  uid: string;
  name: string | null;
  iban: string | null;
}
export interface Paid {
  vendor_key: number;
  invoice_number: string;
  issued_on: string;
  total: number;
  currency: string;
  paid_on: string;
}
export interface Blacklisted {
  name: string;
  uid: string;
  iban: string;
  reason: string;
}

const TRAIN = trainJson as unknown as DocRecord[];
const TEST = testJson as unknown as DocRecord[];
const DB = dbJson as unknown as { vendors: Vendor[]; blacklist: Blacklisted[]; paid: Paid[] };
/** The company database the checks run against: vendor master, blacklist, past payments. */
export const COMPANY_DB: { readonly vendors: readonly Vendor[]; readonly blacklist: readonly Blacklisted[]; readonly paid: readonly Paid[] } = DB;

export const SOURCES: ReadonlyArray<{ key: DataSource; label: string; n: number; note: string }> = [
  { key: "train", label: "Train set", n: TRAIN.length, note: "The right answer is known for every invoice. The model's answer is shown beside it, so wrong calls stand out." },
  { key: "test", label: "Test set", n: TEST.length, note: "No answers. Every value and every decision is the model's." },
];
export const sourceLabel = (s: DataSource) => SOURCES.find((x) => x.key === s)?.label ?? s;

const BY_ID = new Map<string, { rec: DocRecord; split: Split }>();
TRAIN.forEach((rec) => BY_ID.set(rec.id, { rec, split: "train" }));
TEST.forEach((rec) => BY_ID.set(rec.id, { rec, split: "test" }));

export const isDocId = (id: string) => /^doc-[0-9a-f]{12}$/.test(id);
export const findDoc = (id: string) => BY_ID.get(id);
export const docsOf = (split: Split) => (split === "train" ? TRAIN : TEST);

/* ---------- fields ---------- */

export type DocField =
  | "name"
  | "uid"
  | "street"
  | "house_number"
  | "zip"
  | "city"
  | "country"
  | "number"
  | "issued_on"
  | "due_on"
  | "currency"
  | "subtotal"
  | "total"
  | "iban"
  | "reference";
type Kind = "text" | "mono" | "date" | "amount" | "iban" | "currency" | "country";

export const DOC_FIELDS: ReadonlyArray<{ k: DocField; label: string; group: string; kind: Kind }> = [
  { k: "name", label: "Vendor", group: "Supplier", kind: "text" },
  { k: "uid", label: "UID", group: "Supplier", kind: "mono" },
  { k: "street", label: "Street", group: "Supplier", kind: "text" },
  { k: "house_number", label: "House number", group: "Supplier", kind: "text" },
  { k: "zip", label: "ZIP", group: "Supplier", kind: "text" },
  { k: "city", label: "City", group: "Supplier", kind: "text" },
  { k: "country", label: "Country", group: "Supplier", kind: "country" },
  { k: "number", label: "Invoice number", group: "Invoice", kind: "mono" },
  { k: "issued_on", label: "Invoice date", group: "Invoice", kind: "date" },
  { k: "due_on", label: "Due date", group: "Invoice", kind: "date" },
  { k: "currency", label: "Currency", group: "Amounts", kind: "currency" },
  { k: "subtotal", label: "Subtotal", group: "Amounts", kind: "amount" },
  { k: "total", label: "Total", group: "Amounts", kind: "amount" },
  { k: "iban", label: "IBAN", group: "Payment", kind: "iban" },
  { k: "reference", label: "Reference", group: "Payment", kind: "mono" },
];
const KIND = Object.fromEntries(DOC_FIELDS.map((f) => [f.k, f.kind])) as Record<DocField, Kind>;
export const isMono = (k: DocField) => KIND[k] === "mono" || KIND[k] === "iban";

/** Every field as text in one canonical form (ISO dates, 2-decimal amounts, IBAN without spaces). null = not on the invoice. */
export type Flat = Record<DocField, string | null>;
export type FlatEdits = Partial<Flat>;

const amt = (n: number | null) => (n == null ? null : n.toFixed(2));

export function flatten(e: Extraction): Flat {
  const a = e.issuer.address;
  return {
    name: e.issuer.name,
    uid: e.issuer.uid,
    street: a.street,
    house_number: a.house_number,
    zip: a.zip,
    city: a.city,
    country: a.country,
    number: e.number,
    issued_on: e.issued_on,
    due_on: e.due_on,
    currency: e.currency,
    subtotal: amt(e.subtotal),
    total: amt(e.total),
    iban: e.payment.iban,
    reference: e.payment.reference,
  };
}

/** A value as shown to a person. */
export function showField(k: DocField, v: string | null): string {
  if (v == null) return "—";
  const kind = KIND[k];
  if (kind === "date") return dmy(v);
  if (kind === "amount") return fmt(Number(v));
  if (kind === "iban") return v.replace(/(.{4})(?=.)/g, "$1 ");
  return v;
}

export const FIELD_HINT: Partial<Record<Kind, string>> = {
  date: "dd.mm.yyyy",
  currency: "CHF or EUR",
  country: "two letters, for example CH",
};
export const hintOf = (k: DocField) => FIELD_HINT[KIND[k]];

/** Checks what a person typed. An empty value means "not on the invoice". */
export function parseField(k: DocField, raw: string): { v: string | null } | { err: string } {
  const t = raw.trim();
  if (!t || t === "—") return { v: null };
  switch (KIND[k]) {
    case "date": {
      const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t);
      if (!m || +m[2] < 1 || +m[2] > 12 || +m[1] < 1 || +m[1] > 31) return { err: "Enter the date as dd.mm.yyyy, for example 29.12.2026." };
      return { v: `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` };
    }
    case "amount": {
      const n = parseFloat(t.replace(/['’\s]/g, "").replace(",", "."));
      if (!/^-?[\d'’\s]*[.,]?\d*$/.test(t) || !isFinite(n)) return { err: "Enter the amount as a number, for example 742.50." };
      return { v: n.toFixed(2) };
    }
    case "iban": {
      const s = t.replace(/\s/g, "").toUpperCase();
      if (!/^[A-Z0-9]{5,34}$/.test(s)) return { err: "An IBAN has only letters and digits, 34 at most." };
      return { v: s };
    }
    case "currency": {
      const s = t.toUpperCase();
      return s === "CHF" || s === "EUR" ? { v: s } : { err: "Currency is CHF or EUR." };
    }
    case "country": {
      const s = t.toUpperCase();
      return /^[A-Z]{2}$/.test(s) ? { v: s } : { err: "Enter the two-letter country code, for example CH." };
    }
    default:
      return { v: t };
  }
}

/* ---------- checks against the company database ---------- */

const VENDOR_BY_UID = new Map(DB.vendors.map((v) => [v.uid, v]));
const PAID = new Map(DB.paid.map((p) => [`${p.vendor_key}|${p.invoice_number}`, p]));
const BL_UID = new Map(DB.blacklist.map((b) => [b.uid, b]));
const BL_IBAN = new Map(DB.blacklist.map((b) => [b.iban, b]));
const BL_NAME = new Map(DB.blacklist.filter((b) => b.name).map((b) => [b.name.trim().toLowerCase(), b]));

const IBAN_LENGTHS: Record<string, number> = {
  CH: 21, LI: 21, DE: 22, AT: 20, FR: 27, MC: 27, BE: 16, LU: 20, NL: 18,
  IT: 27, SM: 27, IE: 22, ES: 24, PT: 25, FI: 18, MT: 31, GR: 27,
};
const MOD10_TABLE = [0, 9, 4, 6, 8, 2, 7, 1, 3, 5] as const;

function mod97(s: string): number {
  let rem = 0;
  for (const ch of s) {
    const d = parseInt(ch, 36);
    rem = (d > 9 ? rem * 100 + d : rem * 10 + d) % 97;
  }
  return rem;
}

/** ISO 13616 length + mod-97 check, matching src/rules.py. */
export function ibanValid(iban: string): boolean {
  const s = iban.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const expected = IBAN_LENGTHS[s.slice(0, 2)];
  if (expected !== undefined && s.length !== expected) return false;
  return mod97(s.slice(4) + s.slice(0, 4)) === 1;
}

export function isQrIban(iban: string): boolean {
  const s = iban.replace(/\s/g, "").toUpperCase();
  if (s.length !== 21 || (s.slice(0, 2) !== "CH" && s.slice(0, 2) !== "LI")) return false;
  const iid = Number(s.slice(4, 9));
  return /^\d{5}$/.test(s.slice(4, 9)) && iid >= 30000 && iid <= 31999;
}

export function qrRefValid(ref: string): boolean {
  const s = ref.replace(/\s/g, "").toUpperCase();
  if (!s) return true;
  if (s.startsWith("RF")) {
    if (!/^RF\d{2}[A-Z0-9]{1,21}$/.test(s)) return false;
    return mod97(s.slice(4) + s.slice(0, 4)) === 1;
  }
  if (/^\d{27}$/.test(s)) {
    let carry = 0;
    for (const ch of s.slice(0, -1)) carry = MOD10_TABLE[(carry + Number(ch)) % 10];
    return (10 - carry) % 10 === Number(s[26]);
  }
  return false;
}

export const vendorId = (key: number) => `V-${String(key).padStart(4, "0")}`;
const shortIban = (s: string) => (s.length > 10 ? `${s.slice(0, 4)} …${s.slice(-4)}` : s);
const plain = (reason: string) => reason.replace(/_/g, " ");

export type DocCheckKey = "vendor" | "blacklist" | "iban" | "reference" | "duplicate" | "complete" | "dates" | "amounts";
export interface DocCheck {
  key: DocCheckKey;
  label: string;
  st: "pass" | "fail" | "skip";
  detail: string;
  /** One line for the list when this check fails. */
  short: string;
}

/** Upper plausible VAT bound matching src/rules.py. */
const MAX_VAT = 0.15;

/**
 * Full company DB + Swiss QR/IBAN + dates + Stage-2 VAT policy checks (matching src/rules.py).
 */
export function runChecks(f: Flat, diag?: DocDiag): DocCheck[] {
  const v = f.uid ? VENDOR_BY_UID.get(f.uid) : undefined;
  const out: DocCheck[] = [];
  const add = (key: DocCheckKey, label: string, st: DocCheck["st"], detail: string, short = "") => out.push({ key, label, st, detail, short });

  if (!f.uid) add("vendor", "Vendor in company database", "fail", "No UID on the invoice, so the vendor cannot be identified.", "No UID on the invoice");
  else if (!v) add("vendor", "Vendor in company database", "fail", `No vendor with UID ${f.uid}.`, "Unknown vendor UID");
  else add("vendor", "Vendor in company database", "pass", `${vendorId(v.vendor_key)}, matched by UID ${f.uid}.`);

  const bl =
    (f.uid && BL_UID.get(f.uid)) ||
    (f.iban && BL_IBAN.get(f.iban)) ||
    (f.name && BL_NAME.get(f.name.trim().toLowerCase())) ||
    null;
  if (bl) add("blacklist", "Not on the blacklist", "fail", `${bl.name} is listed: ${plain(bl.reason)}.`, `Blacklisted: ${plain(bl.reason)}`);
  else add("blacklist", "Not on the blacklist", "pass", "Vendor name, UID and IBAN are clear.");

  if (!f.iban) add("iban", "IBAN is valid and on file", "fail", "No IBAN on the invoice.", "No IBAN on the invoice");
  else if (!ibanValid(f.iban)) add("iban", "IBAN is valid and on file", "fail", `${shortIban(f.iban)} fails the ISO 13616 length or Mod-97 checksum.`, "Invalid IBAN checksum");
  else if (v?.iban && v.iban !== f.iban)
    add("iban", "IBAN is valid and on file", "fail", `Invoice ${shortIban(f.iban)}, on file ${shortIban(v.iban)}.`, "IBAN differs from vendor record");
  else add("iban", "IBAN is valid and on file", "pass", v?.iban ? "Checksum valid, matches vendor record." : "Checksum valid. No IBAN stored on vendor record.");

  const ref = f.reference ? f.reference.replace(/\s/g, "").toUpperCase() : "";
  const qrIban = f.iban ? isQrIban(f.iban) : false;
  const isQrr = /^\d{27}$/.test(ref);
  if (ref && !qrRefValid(ref))
    add("reference", "QR / RF payment reference", "fail", `Reference ${ref} fails ISO-11649 RF or 27-digit QRR Mod-10 checksum.`, "Invalid payment reference");
  else if (qrIban && !isQrr)
    add("reference", "QR / RF payment reference", "fail", "Swiss QR-IBAN requires a 27-digit QRR payment reference.", "QR-IBAN missing QRR ref");
  else if (isQrr && f.iban && !qrIban)
    add("reference", "QR / RF payment reference", "fail", "27-digit QRR reference paired with a non-QR IBAN.", "QRR paired with non-QR IBAN");
  else
    add("reference", "QR / RF payment reference", "pass", ref ? `Valid ${isQrr ? "27-digit QRR" : "ISO-11649 RF"} reference.` : "Standard IBAN without QR reference.");

  const dup = v && f.number ? PAID.get(`${v.vendor_key}|${f.number}`) : undefined;
  if (!v) add("duplicate", "Not paid before", "skip", "Not run: no vendor record to look up payments for.");
  else if (dup)
    add("duplicate", "Not paid before", "fail", `Invoice ${dup.invoice_number} was paid on ${dmy(dup.paid_on)}, ${dup.currency} ${fmt(dup.total)}.`, `Already paid on ${dmy(dup.paid_on)}`);
  else add("duplicate", "Not paid before", "pass", "No earlier payment with this invoice number.");

  const missing = [
    !f.number && "invoice number",
    !f.issued_on && "issue date",
    !f.due_on && "due date",
    !f.currency && "currency",
    f.total == null && "total",
  ].filter(Boolean) as string[];
  if (missing.length) add("complete", "Required invoice fields", "fail", `Missing on the invoice: ${missing.join(", ")}.`, `Missing ${missing[0]}`);
  else add("complete", "Required invoice fields", "pass", "Number, issue date, due date, currency and total present.");

  if (!f.issued_on || !f.due_on) add("dates", "Due date not before issue date", "skip", "Not run: issue or due date missing.");
  else if (f.due_on < f.issued_on) add("dates", "Due date not before issue date", "fail", `Due date ${dmy(f.due_on)} precedes issue date ${dmy(f.issued_on)}.`, "Due date before issue date");
  else add("dates", "Due date not before issue date", "pass", `Issued ${dmy(f.issued_on)}, due ${dmy(f.due_on)}.`);

  const sub = f.subtotal == null ? null : Number(f.subtotal);
  const tot = f.total == null ? null : Number(f.total);
  if (tot == null) add("amounts", "Subtotal, VAT & total consistent", "skip", "Not run: total missing.");
  else if (tot <= 0) add("amounts", "Subtotal, VAT & total consistent", "fail", `Total ${fmt(tot)} is non-positive.`, "Non-positive total");
  else if (sub != null && sub <= 0) add("amounts", "Subtotal, VAT & total consistent", "fail", `Subtotal ${fmt(sub)} is non-positive.`, "Non-positive subtotal");
  else if (sub != null && tot < sub - 0.02)
    add("amounts", "Subtotal, VAT & total consistent", "fail", `Total ${fmt(tot)} is lower than subtotal ${fmt(sub)}.`, "Total below subtotal");
  else if (sub != null && sub > 0 && tot > sub * (1 + MAX_VAT)) {
    const pct = Math.round((tot / sub - 1) * 100);
    add("amounts", "Subtotal, VAT & total consistent", "fail", `Total ${fmt(tot)} is ${pct}% above subtotal ${fmt(sub)} (> 15% implausible VAT).`, `VAT ratio ${pct}% implausible`);
  } else if (sub != null && diag?.vatSum != null && Math.abs(sub + diag.vatSum - tot) > 0.05) {
    add(
      "amounts",
      "Subtotal, VAT & total consistent",
      "fail",
      `Subtotal ${fmt(sub)} + printed VAT ${fmt(diag.vatSum)} = ${fmt(sub + diag.vatSum)} != total ${fmt(tot)}.`,
      "Subtotal + printed VAT != total",
    );
  } else {
    const detail =
      sub != null && diag?.vatSum != null
        ? `Subtotal ${fmt(sub)} + VAT ${fmt(diag.vatSum)} = total ${fmt(tot)}.`
        : sub != null
          ? `Subtotal ${fmt(sub)}, total ${fmt(tot)} (${((tot / sub - 1) * 100).toFixed(1)}%).`
          : `Total ${fmt(tot)}.`;
    add("amounts", "Subtotal, VAT & total consistent", "pass", detail);
  }

  return out;
}

/* ---------- one invoice, ready to show ---------- */

export interface DocView {
  rec: DocRecord;
  split: Split;
  /** What is shown before any correction: the truth on train, the model on test. */
  base: Flat;
  model: Flat;
  truth: Flat | null;
  /** base with the corrections applied. */
  flat: Flat;
  edited: DocField[];
  checks: DocCheck[];
  failing: DocCheck[];
  /** The known answer on train, the model's answer on test. */
  answer: Disposition;
  /** What is shown: the answer, or the result of the checks once a value was corrected. */
  decision: Disposition;
  rechecked: boolean;
  /** Train only: the model's decision is not the right one. */
  modelWrong: boolean;
  /** Train only: fields the model read differently from the truth. */
  diffs: DocField[];
  vendor: Vendor | undefined;
}

export function viewOf(rec: DocRecord, split: Split, edits: FlatEdits = {}): DocView {
  const model = flatten(rec.model);
  const truth = rec.truth ? flatten(rec.truth) : null;
  const base = truth ?? model;
  const edited = (Object.keys(edits) as DocField[]).filter((k) => edits[k] !== base[k]);
  const flat = { ...base, ...edits } as Flat;
  const checks = runChecks(flat, rec.diag);
  const failing = checks.filter((c) => c.st === "fail");
  const answer = rec.truthDisp ?? rec.modelDisp;
  const rechecked = edited.length > 0;
  return {
    rec,
    split,
    base,
    model,
    truth,
    flat,
    edited,
    checks,
    failing,
    answer,
    decision: rechecked ? (failing.length ? "not_pay" : "pay") : answer,
    rechecked,
    modelWrong: !!rec.truthDisp && rec.truthDisp !== rec.modelDisp,
    diffs: truth ? DOC_FIELDS.map((d) => d.k).filter((k) => model[k] !== truth[k]) : [],
    vendor: flat.uid ? VENDOR_BY_UID.get(flat.uid) : undefined,
  };
}

/** The one line that explains the decision. */
export function reasonOf(v: DocView): string {
  if (v.failing.length) return v.failing[0].short;
  if (v.decision === "pay") return "All checks pass";
  return v.split === "train" ? "Refused on printed VAT or reference check" : "Refused on printed VAT or reference audit";
}

/* ---------- as rows of the inbox ---------- */

/** What the inbox shows beyond the basics. */
export interface DocRowInfo {
  issue: string;
  /** Train only: what the model decided, when that is not the right answer. */
  modelSaid: Disposition | null;
  noTotal: boolean;
  due: string | null;
  issued: string | null;
}

export type RiskBand = "High" | "Medium" | "Low";

export interface DocRisks {
  overdue: boolean;
  dueSoon: boolean;
  highAmount: boolean;
  ocrRisk: boolean;
  llmRisk: boolean;
  ocrNote: string | null;
  llmNote: string | null;
  /** Composite 0-100 risk score: R = max(0.5*M + 0.5*P, 0.85*P). */
  score: number;
  band: RiskBand;
  /** Combined model uncertainty 0-100: M = 1 - (1 - m_ocr)*(1 - m_llm). */
  model: number;
  /** OCR extraction risk 0-100 (m_ocr). */
  mOcr: number;
  /** LLM reasoning risk 0-100 (m_llm). */
  mLlm: number;
  /** Payment exposure 0-100: P = 0.6*p_due + 0.4*p_size. */
  payment: number;
  /** Due urgency 0-100 (p_due). */
  pDue: number;
  /** Amount size 0-100 (p_size). */
  pSize: number;
  dueNote: string;
  sizeNote: string;
  actionNote: string | null;
}

/** One invoice as a row of the invoice worklist and other lists. */
export interface DocRow {
  id: string;
  vendor: string;
  /** Vendor id in the company database; null when the vendor is unknown. */
  vid: string | null;
  number: string;
  cur: Currency;
  total: number;
  decision: Disposition;
  status: "open" | "released" | "blocked";
  /** The first check that failed, if any. */
  failed: DocCheckKey | null;
  /** Days until due; very large when there is no due date. */
  dueDays: number;
  chf: number;
  risks: DocRisks;
  ds: DocRowInfo;
}

function clamp01(v: number, lo = 0, hi = 1): number {
  return Math.max(lo, Math.min(hi, v));
}

function risksOf(v: DocView, dueDays: number, chf: number, total: number, cur: Currency): DocRisks {
  const d = v.rec.diag;
  const f = v.flat;
  const overdue = dueDays < 0;
  const dueSoon = dueDays >= 0 && dueDays <= DUE_SOON_DAYS;
  const highAmount = chf >= HIGH_AMOUNT_CHF;

  const missingKeys = [f.number, f.total, f.iban, f.name].filter((x) => x == null || x === "").length;
  const ocrLowMin = d?.scan && d.ocrMin != null && d.ocrMin < 0.72;
  const ocrRisk = !!d?.scan && (!!ocrLowMin || d.ocrRot || d.ocrLow >= 3);
  const ocrReasons = [
    ocrLowMin && d?.ocrMin != null ? `min line conf ${d.ocrMin.toFixed(2)}` : null,
    d && d.ocrLow > 0 ? `${d.ocrLow} low-conf line${d.ocrLow === 1 ? "" : "s"}` : null,
    d?.ocrRot ? "180° rotated line" : null,
    missingKeys > 0 ? `${missingKeys} missing key field${missingKeys === 1 ? "" : "s"}` : null,
  ].filter(Boolean) as string[];

  let mOcrFrac: number;
  if (!d?.scan) {
    mOcrFrac = clamp01(missingKeys * 0.16, 0, 0.65);
  } else {
    const omin = d.ocrMin ?? 0.96;
    const base = clamp01((0.92 - omin) / 0.45, 0.01, 0.75);
    const lowPenalty = Math.min(d.ocrLow * 0.1, 0.3);
    const rotPenalty = d.ocrRot ? 0.25 : 0;
    const missPenalty = Math.min(missingKeys * 0.22, 0.5);
    mOcrFrac = clamp01(base + lowPenalty + rotPenalty + missPenalty, 0.02, 0.98);
  }

  const checkConflict = (v.failing.length > 0 && v.rec.modelDisp === "pay") || (v.failing.length === 0 && v.rec.modelDisp === "not_pay");
  const llmRisk = !!d && (d.vatOk === false || d.qrDiff.length > 0 || d.guard.length > 0 || !d.parseOk || checkConflict);
  const llmReasons = [
    d?.vatOk === false ? "VAT conservation mismatch" : null,
    d && d.qrDiff.length > 0 ? `QR vs LLM diff (${d.qrDiff.join(", ")})` : null,
    d && d.guard.length > 0 ? `guard repaired ${d.guard.join(", ")}` : null,
    d && !d.parseOk ? "JSON parse retry" : null,
    checkConflict ? `model "${v.rec.modelDisp === "pay" ? "Pay" : "Don't pay"}" disagrees with checks` : null,
  ].filter(Boolean) as string[];

  let mLlmFrac = 0.02;
  if (d && !d.parseOk) mLlmFrac += 0.7;
  if (d?.vatOk === false) mLlmFrac += 0.45;
  if (d && d.qrDiff.length > 0) mLlmFrac += Math.min(0.35 * d.qrDiff.length, 0.6);
  if (d && d.guard.length > 0) mLlmFrac += Math.min(0.28 + 0.08 * (d.guard.length - 1), 0.55);
  if (checkConflict) mLlmFrac += 0.28;
  mLlmFrac = clamp01(mLlmFrac, 0.02, 0.98);

  const modelFrac = 1 - (1 - mOcrFrac) * (1 - mLlmFrac);

  let pDueFrac: number;
  let dueNote: string;
  const dueStr = f.due_on;
  if (!dueStr || dueDays >= 999999) {
    pDueFrac = 0.15;
    dueNote = "Due date not extracted";
  } else if (dueDays > 30) {
    pDueFrac = clamp01(0.1 - (dueDays - 30) * 0.002, 0.02, 0.1);
    dueNote = `Due in ${dueDays}d · ${dmy(dueStr)}`;
  } else if (dueDays > 0) {
    pDueFrac = clamp01(0.28 - (dueDays / 30) * 0.18, 0.1, 0.28);
    dueNote = `Due in ${dueDays}d · ${dmy(dueStr)}`;
  } else if (dueDays === 0) {
    pDueFrac = 0.34;
    dueNote = `Due today · ${dmy(dueStr)}`;
  } else {
    const late = Math.abs(dueDays);
    pDueFrac = clamp01(0.34 + 0.62 * (late / 730) ** 0.75, 0.34, 0.96);
    dueNote = `${late}d overdue · due ${dmy(dueStr)}`;
  }

  const pSizeFrac = clamp01((Math.log10(Math.max(chf, 250) / 250) / Math.log10(600000 / 250)) ** 1.45, 0.02, 1);
  const paymentFrac = 0.55 * pDueFrac + 0.45 * pSizeFrac;
  const score = Math.round(Math.max(0.5 * modelFrac + 0.5 * paymentFrac, 0.85 * paymentFrac, 0.82 * modelFrac) * 100);
  const band: RiskBand = score >= 70 ? "High" : score >= 40 ? "Medium" : "Low";

  const mOcr = Math.round(mOcrFrac * 100);
  const mLlm = Math.round(mLlmFrac * 100);
  const model = Math.round(modelFrac * 100);
  const pDue = Math.round(pDueFrac * 100);
  const pSize = Math.round(pSizeFrac * 100);
  const payment = Math.round(paymentFrac * 100);

  const ocrNote = ocrReasons.length
    ? ocrReasons.join(" · ")
    : !d?.scan
      ? "digital PDF · text layer"
      : d.ocrMin != null
        ? `scan min line ${d.ocrMin.toFixed(2)}`
        : "scanned document";
  const llmNote = llmReasons.length
    ? llmReasons.join(" · ")
    : d?.vatOk === true
      ? "VAT & schema checks consistent"
      : "deterministic checks consistent";
  const sizeNote =
    f.total == null
      ? "Total missing"
      : cur === "EUR"
        ? `EUR ${fmt(total)} (≈ CHF ${fmt(chf)})`
        : `CHF ${fmt(total)}`;

  let actionNote: string | null = null;
  if (v.failing.length > 0) {
    const issue = v.failing[0].label;
    actionNote = f.due_on
      ? `${dueDays < 0 ? "Past due" : `Before ${dmy(f.due_on)}`}: resolve ${issue.toLowerCase()} with ${f.name ?? "vendor"}, or keep blocked.`
      : `Resolve ${issue.toLowerCase()} with ${f.name ?? "vendor"} before releasing payout.`;
  } else if (mOcr >= 25 || mLlm >= 25) {
    actionNote = `Verify extracted fields against the scan (${mOcr >= mLlm ? ocrNote : llmNote}) before approving.`;
  } else if (overdue) {
    actionNote = `${Math.abs(dueDays)}d overdue with all checks passing — prioritize release or vendor confirmation.`;
  }

  return {
    overdue,
    dueSoon,
    highAmount,
    ocrRisk,
    llmRisk,
    ocrNote,
    llmNote,
    score,
    band,
    model,
    mOcr,
    mLlm,
    payment,
    pDue,
    pSize,
    dueNote,
    sizeNote,
    actionNote,
  };
}

export function rowOf(v: DocView, status: DocRow["status"] = "open"): DocRow {
  const f = v.flat;
  const total = f.total == null ? 0 : Number(f.total);
  const cur: Currency = f.currency === "EUR" ? "EUR" : "CHF";
  const dueDays = f.due_on ? days(f.due_on) : Number.MAX_SAFE_INTEGER;
  const chf = cur === "EUR" ? total * FX_EUR_CHF : total;
  return {
    id: v.rec.id,
    vendor: f.name ?? "No vendor name",
    vid: v.vendor ? vendorId(v.vendor.vendor_key) : null,
    number: f.number ?? "—",
    cur,
    total,
    decision: v.decision,
    status,
    failed: v.failing.length ? v.failing[0].key : null,
    dueDays,
    chf,
    risks: risksOf(v, dueDays, chf, total, cur),
    ds: {
      issue: reasonOf(v),
      modelSaid: v.modelWrong ? v.rec.modelDisp : null,
      noTotal: f.total == null,
      due: f.due_on,
      issued: f.issued_on,
    },
  };
}

const PAID_HIST = new Map<number, { count: number; avgChf: number }>();
{
  const acc = new Map<number, { sum: number; count: number }>();
  for (const p of DB.paid) {
    const tot = Number(p.total) || 0;
    const chf = p.currency === "EUR" ? tot * FX_EUR_CHF : tot;
    const prev = acc.get(p.vendor_key) ?? { sum: 0, count: 0 };
    prev.sum += chf;
    prev.count += 1;
    acc.set(p.vendor_key, prev);
  }
  for (const [k, v] of acc) {
    PAID_HIST.set(k, { count: v.count, avgChf: v.count ? v.sum / v.count : 0 });
  }
}

export function vendorHistory(uid: string | null): { count: number; avgChf: number } | null {
  if (!uid) return null;
  const v = VENDOR_BY_UID.get(uid);
  if (!v) return null;
  return PAID_HIST.get(v.vendor_key) ?? null;
}

/** Review order: vendor by vendor, oldest invoice first, so the same layout comes back to back. */
export function reviewOrder(split: Split): string[] {
  return docsOf(split)
    .map((rec) => {
      const f = flatten(rec.truth ?? rec.model);
      return { id: rec.id, key: `${(f.name ?? "￿").toLowerCase()}|${f.issued_on ?? ""}|${rec.id}` };
    })
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .map((x) => x.id);
}
