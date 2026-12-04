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
import { FX_EUR_CHF, TODAY } from "./constants";
import { days, dmy, fmt } from "./format";
import type { CheckKey, Currency, Invoice } from "./types";

/* ---------- shapes ---------- */

export type DataSource = "train" | "test" | "sample";
export type Split = "train" | "test";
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

export interface DocRecord {
  id: string;
  pages: number;
  model: Extraction;
  modelDisp: Disposition;
  /** Ground truth, train set only. */
  truth?: Extraction;
  truthDisp?: Disposition;
}

interface Vendor {
  vendor_key: number;
  uid: string;
  name: string | null;
  iban: string | null;
}
interface Paid {
  vendor_key: number;
  invoice_number: string;
  issued_on: string;
  total: number;
  currency: string;
  paid_on: string;
}
interface Blacklisted {
  name: string;
  uid: string;
  iban: string;
  reason: string;
}

const TRAIN = trainJson as unknown as DocRecord[];
const TEST = testJson as unknown as DocRecord[];
const DB = dbJson as unknown as { vendors: Vendor[]; blacklist: Blacklisted[]; paid: Paid[] };

export const SOURCES: ReadonlyArray<{ key: DataSource; label: string; n: number; note: string }> = [
  { key: "train", label: "Train set", n: TRAIN.length, note: "The right answer is known for every invoice. The model's answer is shown beside it, so wrong calls stand out." },
  { key: "test", label: "Test set", n: TEST.length, note: "No answers. Every value and every decision is the model's." },
  { key: "sample", label: "Sample", n: 12, note: "The 12 hand-made invoices the screens were designed with." },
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

/** ISO 13616 mod-97 check. */
export function ibanValid(iban: string): boolean {
  const s = iban.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  let rem = 0;
  for (const ch of s.slice(4) + s.slice(0, 4)) {
    const d = parseInt(ch, 36);
    rem = (d > 9 ? rem * 100 + d : rem * 10 + d) % 97;
  }
  return rem === 1;
}

export const vendorId = (key: number) => `V-${String(key).padStart(4, "0")}`;
const shortIban = (s: string) => (s.length > 10 ? `${s.slice(0, 4)} …${s.slice(-4)}` : s);
const plain = (reason: string) => reason.replace(/_/g, " ");

export type DocCheckKey = "vendor" | "blacklist" | "iban" | "duplicate" | "complete" | "amounts";
export interface DocCheck {
  key: DocCheckKey;
  label: string;
  st: "pass" | "fail" | "skip";
  detail: string;
  /** One line for the inbox when this check fails. */
  short: string;
}

/** VAT in this data is 8.1% at most; anything clearly above means the total does not follow from the subtotal. */
const MAX_VAT = 0.0815;

/**
 * The six checks. On the 400 train invoices every failing check goes with a refused invoice;
 * about 25 refused invoices pass all six (the reason is on the page, not in these fields).
 */
export function runChecks(f: Flat): DocCheck[] {
  const v = f.uid ? VENDOR_BY_UID.get(f.uid) : undefined;
  const out: DocCheck[] = [];
  const add = (key: DocCheckKey, label: string, st: DocCheck["st"], detail: string, short = "") => out.push({ key, label, st, detail, short });

  if (!f.uid) add("vendor", "Vendor in company database", "fail", "No UID on the invoice, so the vendor cannot be identified.", "No UID on the invoice");
  else if (!v) add("vendor", "Vendor in company database", "fail", `No vendor with UID ${f.uid}.`, "Unknown vendor");
  else add("vendor", "Vendor in company database", "pass", `${vendorId(v.vendor_key)}, matched by UID ${f.uid}.`);

  const bl = (f.uid && BL_UID.get(f.uid)) || (f.iban && BL_IBAN.get(f.iban)) || null;
  if (bl) add("blacklist", "Not on the blacklist", "fail", `${bl.name} is listed: ${plain(bl.reason)}.`, `Blacklisted: ${plain(bl.reason)}`);
  else add("blacklist", "Not on the blacklist", "pass", "Neither the UID nor the IBAN is listed.");

  if (!f.iban) add("iban", "IBAN is valid and on file", "fail", "No IBAN on the invoice.", "No IBAN on the invoice");
  else if (!ibanValid(f.iban)) add("iban", "IBAN is valid and on file", "fail", `${shortIban(f.iban)} fails the IBAN checksum: a digit is wrong or was misread.`, "IBAN fails its checksum");
  else if (v?.iban && v.iban !== f.iban)
    add("iban", "IBAN is valid and on file", "fail", `Invoice ${shortIban(f.iban)}, on file ${shortIban(v.iban)}.`, "IBAN differs from the one on file");
  else add("iban", "IBAN is valid and on file", "pass", v?.iban ? "Checksum correct, same IBAN as on file." : "Checksum correct. No IBAN on file for this vendor to compare with.");

  const dup = v && f.number ? PAID.get(`${v.vendor_key}|${f.number}`) : undefined;
  if (!v) add("duplicate", "Not paid before", "skip", "Not run: no vendor record to look up payments for.");
  else if (dup)
    add("duplicate", "Not paid before", "fail", `Invoice ${dup.invoice_number} was paid on ${dmy(dup.paid_on)}, ${dup.currency} ${fmt(dup.total)}.`, `Already paid on ${dmy(dup.paid_on)}`);
  else add("duplicate", "Not paid before", "pass", "No earlier payment with this invoice number.");

  const missing = [!f.number && "invoice number", !f.total && "total"].filter(Boolean) as string[];
  if (missing.length) add("complete", "Number and total are there", "fail", `Missing on the invoice: ${missing.join(" and ")}.`, `No ${missing.join(" or ")}`);
  else add("complete", "Number and total are there", "pass", "Both were read.");

  const sub = f.subtotal == null ? null : Number(f.subtotal);
  const tot = f.total == null ? null : Number(f.total);
  if (sub == null || tot == null || sub <= 0) add("amounts", "Total follows from the subtotal", "skip", "Not run: subtotal or total missing.");
  else if (tot > sub * (1 + MAX_VAT)) {
    const pct = Math.round((tot / sub - 1) * 100);
    add("amounts", "Total follows from the subtotal", "fail", `Total ${fmt(tot)} is ${pct}% above the subtotal ${fmt(sub)}. VAT is 8.1% at most.`, `Total ${pct}% above the subtotal`);
  } else add("amounts", "Total follows from the subtotal", "pass", `Subtotal ${fmt(sub)}, total ${fmt(tot)} (${((tot / sub - 1) * 100).toFixed(1)}%).`);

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
  const checks = runChecks(flat);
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
  return v.split === "train" ? "Refused, but no database check explains it" : "Model says don’t pay, all database checks pass";
}

/* ---------- as rows of the inbox ---------- */

/** What the inbox needs beyond `Invoice` for a real invoice. */
export interface DocRowInfo {
  issue: string;
  /** Train only: what the model decided, when that is not the right answer. */
  modelSaid: Disposition | null;
  noTotal: boolean;
  due: string | null;
  issued: string | null;
}
export type DocRow = Invoice & { dueDays: number; chf: number; ds: DocRowInfo };

const CHECK_KEY: Record<DocCheckKey, CheckKey> = {
  vendor: "vendor",
  blacklist: "vendor",
  iban: "iban",
  duplicate: "duplicate",
  complete: "totals",
  amounts: "totals",
};

export function rowOf(v: DocView, status: Invoice["status"] = "open"): DocRow {
  const f = v.flat;
  const total = f.total == null ? 0 : Number(f.total);
  const cur: Currency = f.currency === "EUR" ? "EUR" : "CHF";
  return {
    id: v.rec.id,
    vendor: f.name ?? "No vendor name",
    vid: v.vendor ? vendorId(v.vendor.vendor_key) : null,
    // Language and source are not in the data; the inbox does not show them for these rows.
    lang: "EN",
    source: "Scan",
    file: `${v.rec.id}.pdf`,
    number: f.number ?? "—",
    date: f.issued_on ?? TODAY,
    due: f.due_on ?? f.issued_on ?? TODAY,
    po: "—",
    cur,
    total,
    decision: v.decision,
    status,
    ocr: 1,
    minConf: 1,
    failed: v.failing.length ? CHECK_KEY[v.failing[0].key] : null,
    reason: reasonOf(v),
    received: `${f.issued_on ?? TODAY}T09:00`,
    dueDays: f.due_on ? days(f.due_on) : Number.MAX_SAFE_INTEGER,
    chf: cur === "EUR" ? total * FX_EUR_CHF : total,
    ds: {
      issue: reasonOf(v),
      modelSaid: v.modelWrong ? v.rec.modelDisp : null,
      noTotal: f.total == null,
      due: f.due_on,
      issued: f.issued_on,
    },
  };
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
