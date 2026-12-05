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
import { FX_EUR_CHF } from "./constants";
import { days, dmy, fmt } from "./format";
import { BUILTIN_CHECKS, DEFAULT_POLICY, evalRule, fieldKind, fieldLabel, isCustomKey, opTemplate, valueText, type Condition, type Policy, type RuleCtx, type RuleEffect } from "./rules";
import { getPolicy } from "./settings-store";
import type { Currency } from "./types";

/* ---------- shapes ---------- */

/** Where an invoice comes from: the challenge's train or test set, or uploaded on this machine. */
export type Split = "train" | "test" | "upload";
/** The data set the app shows. Uploads show on top of either. */
export type DataSource = "train" | "test";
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

/** A low-confidence OCR line: page, x1, y1, x2, y2 (page fractions), confidence, text. */
export type OcrLowBox = readonly [number, number, number, number, number, number, string];

/** What the pipeline noticed while reading one invoice (scripts/build_web_data.py). */
export interface DocDiag {
  /** A scanned or photographed page, read by OCR rather than from a text layer. */
  scan: boolean;
  /** Lowest OCR line confidence, 0–1. */
  ocrMin: number | null;
  /** Lines read with confidence below 0.75. */
  ocrLow: number;
  /** A line was read upside down. */
  ocrRot: boolean;
  /** The five least certain OCR lines, to mark on the page. */
  ocrLowBoxes?: readonly OcrLowBox[];
  /** Sum of the VAT amounts printed on the invoice, when they were read. */
  vatSum: number | null;
  /** Subtotal + printed VAT = total, within 5 centimes. */
  vatOk: boolean | null;
  /** Printed VAT lines: rate %, base, amount. */
  vatLines: ReadonlyArray<readonly [number | null, number | null, number | null]>;
  qrPresent: boolean;
  /** Fields where the Swiss QR code disagrees with what the model read. */
  qrDiff: readonly string[];
  /** Fields the post-processing guard changed in the model's answer. */
  guard: readonly string[];
  /** The model's JSON parsed on the first try. */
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
  /** Pipeline telemetry; absent when the build had no OCR/QR/VAT caches. */
  diag?: DocDiag;
  /** Uploaded invoices only: the file and how it was read. */
  uploaded?: UploadInfo;
}

/** How an uploaded invoice was read (scripts/extract_upload.py). */
export interface UploadInfo {
  /** The file name as uploaded. */
  name: string;
  /** ISO time of the upload. */
  at: string;
  /** text: the PDF's text layer; ocr: local OCR; vision: the vision model; none: no model reached, fields empty. */
  method: "text" | "ocr" | "vision" | "none";
  model: string | null;
  ext: "pdf" | "png" | "jpg";
  /** Seconds the reading took. */
  seconds?: number;
  /** Fields the invoice's Swiss QR code set. */
  qrFields?: string[];
  /** Why the fields are empty, when the model could not be reached or did not answer. */
  error?: string;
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
export const sourceLabel = (s: Split) => (s === "upload" ? "Uploaded" : (SOURCES.find((x) => x.key === s)?.label ?? s));

const BY_ID = new Map<string, { rec: DocRecord; split: Split }>();
TRAIN.forEach((rec) => BY_ID.set(rec.id, { rec, split: "train" }));
TEST.forEach((rec) => BY_ID.set(rec.id, { rec, split: "test" }));
/** Invoices uploaded on this machine, newest first. Filled in the browser by the dataset store. */
let UPLOADS: DocRecord[] = [];

export const isDocId = (id: string) => /^doc-[0-9a-f]{12}$/.test(id);
export const findDoc = (id: string) => BY_ID.get(id);
export const docsOf = (split: Split): DocRecord[] => (split === "train" ? TRAIN : split === "test" ? TEST : UPLOADS);

/**
 * Adds uploaded invoices, so `findDoc` and the inbox know them. Their decision is what the checks
 * say (no failing check: pay), worked out here so it follows the checks of this browser. An id
 * that is already a train or test invoice is left alone. Returns every upload, newest first.
 */
export function registerUploads(recs: readonly DocRecord[]): DocRecord[] {
  const next = new Map(UPLOADS.map((r) => [r.id, r]));
  for (const r of recs) {
    const hit = BY_ID.get(r.id);
    if (hit && hit.split !== "upload") continue;
    const rec: DocRecord = { ...r, modelDisp: runChecks(flatten(r.model)).some((c) => c.st === "fail") ? "not_pay" : "pay" };
    BY_ID.set(rec.id, { rec, split: "upload" });
    next.set(rec.id, rec);
  }
  const at = (r: DocRecord) => r.uploaded?.at ?? "";
  UPLOADS = [...next.values()].sort((a, b) => (at(a) < at(b) ? 1 : at(a) > at(b) ? -1 : 0));
  return UPLOADS;
}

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

/** Legal forms dropped before comparing names, so "Perret Sàrl" and "Perret SA" are the same name. */
const LEGAL_FORM = /\b(ag|gmbh|sa|sàrl|sarl|sagl|sas|sasu|snc|bv|nv|oy|ab|as|dac|ltd|limited|plc|kg|ek|ug|spa|srl|sl|llc|inc|co|cie|fils)\b/g;
/** A company name reduced to its distinctive words: lower case, no punctuation, no legal form. */
export const nameKey = (n: string) =>
  n
    .normalize("NFC")
    .toLocaleLowerCase("de-CH")
    .replace(/[.,&'’()\-/]+/g, " ")
    .replace(/\b([a-z])\s(?=[a-z]\b)/g, "$1") // "s a r l" → "sarl", "e k" → "ek"
    .replace(LEGAL_FORM, " ")
    .replace(/\s+/g, " ")
    .trim();
/**
 * The blacklist by name. A fake-invoice campaign keeps the name and changes the UID and IBAN, so a
 * match by UID or IBAN alone misses it. On the 400 train invoices every exact name match is refused,
 * and no vendor in the master shares a name with a blacklisted one.
 */
const BL_NAME = new Map<string, Blacklisted>(DB.blacklist.map((b) => [nameKey(b.name), b]));

/** IBAN lengths by country (ISO 13616), for the countries this data can contain. */
const IBAN_LENGTHS: Record<string, number> = {
  CH: 21, LI: 21, DE: 22, AT: 20, FR: 27, MC: 27, BE: 16, LU: 20, NL: 18,
  IT: 27, SM: 27, IE: 22, ES: 24, PT: 25, FI: 18, MT: 31, GR: 27,
};
/** Recursive mod-10 table of the Swiss QR reference (QRR). */
const MOD10_TABLE = [0, 9, 4, 6, 8, 2, 7, 1, 3, 5] as const;

function mod97(s: string): number {
  let rem = 0;
  for (const ch of s) {
    const d = parseInt(ch, 36);
    rem = (d > 9 ? rem * 100 + d : rem * 10 + d) % 97;
  }
  return rem;
}

/** ISO 13616: length for the country and mod-97 checksum. */
export function ibanValid(iban: string): boolean {
  const s = iban.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const expected = IBAN_LENGTHS[s.slice(0, 2)];
  if (expected !== undefined && s.length !== expected) return false;
  return mod97(s.slice(4) + s.slice(0, 4)) === 1;
}

/** A Swiss QR-IBAN: CH/LI with an institution id from 30000 to 31999. It needs a 27-digit QR reference. */
export function isQrIban(iban: string): boolean {
  const s = iban.replace(/\s/g, "").toUpperCase();
  if (s.length !== 21 || (s.slice(0, 2) !== "CH" && s.slice(0, 2) !== "LI")) return false;
  const iid = s.slice(4, 9);
  return /^\d{5}$/.test(iid) && Number(iid) >= 30000 && Number(iid) <= 31999;
}

/** An RF creditor reference (ISO 11649, mod-97) or a 27-digit QR reference (mod-10 recursive). */
export function qrRefValid(ref: string): boolean {
  const s = ref.replace(/\s/g, "").toUpperCase();
  if (!s) return true;
  if (s.startsWith("RF")) return /^RF\d{2}[A-Z0-9]{1,21}$/.test(s) && mod97(s.slice(4) + s.slice(0, 4)) === 1;
  if (/^\d{27}$/.test(s)) {
    let carry = 0;
    for (const ch of s.slice(0, -1)) carry = MOD10_TABLE[(carry + Number(ch)) % 10];
    return (10 - carry) % 10 === Number(s[26]);
  }
  return false;
}

export const vendorId = (key: number) => `V-${String(key).padStart(4, "0")}`;
const shortIban = (s: string) => (s.length > 10 ? `${s.slice(0, 4)} …${s.slice(-4)}` : s);
/** A blacklist reason code as words ("fake_invoice_campaign" → "fake invoice campaign"), translatable. */
const plain = (reason: string): Msg => msg(reason.replace(/_/g, " "));

/* ---------- display text that a screen can translate ---------- */

export type MsgVar = string | number | Msg;
/**
 * Display text as an English template and its values, so a screen can show it in the reader's
 * language: `say(m, t)`. The English template is the key of the translation tables
 * (`src/lib/i18n/messages/invoice.ts`); a value can itself be a Msg, translated the same way.
 * `raw` templates hold no words (only placeholders and punctuation) and are filled as they are.
 */
export interface Msg {
  en: string;
  vars?: Record<string, MsgVar>;
  raw?: true;
}
const msg = (en: string, vars?: Record<string, MsgVar>): Msg => (vars ? { en, vars } : { en });
/** Several pieces joined by `sep`, each translated on its own. */
const joinMsg = (parts: ReadonlyArray<MsgVar>, sep: string): Msg => ({
  en: parts.map((_, i) => `{${i}}`).join(sep),
  vars: Object.fromEntries(parts.map((p, i) => [String(i), p])),
  raw: true,
});
const fillVars = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
/** A Msg as text: in English without `t`, in the reader's language with the `t` of `useT()`. */
export function say(m: Msg, t?: (en: string, vars?: Record<string, string | number>) => string): string {
  const vars: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(m.vars ?? {})) vars[k] = typeof v === "object" ? say(v, t) : v;
  return m.raw || !t ? fillVars(m.en, vars) : t(m.en, vars);
}

/** A built-in check, or `custom:<id>` for one of the company's own checks (Settings › Custom checks). */
export type DocCheckKey = "vendor" | "blacklist" | "iban" | "reference" | "duplicate" | "complete" | "dates" | "amounts" | `custom:${string}`;
export interface DocCheck {
  key: DocCheckKey;
  /** Fixed English text, also the translation key: `t(c.label)`. A custom check's label is its name: show it with `checkLabel`. */
  label: string;
  st: "pass" | "fail" | "skip";
  /** In English; `detailMsg` is the same text, translatable. */
  detail: string;
  /** One line for the inbox when this check fails, in English; `shortMsg` is the same text, translatable. */
  short: string;
  detailMsg: Msg;
  shortMsg: Msg;
  /** Custom checks only: what a failure means. Both fail; "review" reads "Needs review". */
  effect?: RuleEffect;
}

/** A check's label as shown: built-in labels are translated, a custom check's name never is. */
export const checkLabel = (c: Pick<DocCheck, "key" | "label">, t: (en: string) => string) => (isCustomKey(c.key) ? c.label : t(c.label));
/** A check's label as a Msg, for sentences that name it. */
const labelMsg = (c: DocCheck): Msg => (isCustomKey(c.key) ? { en: c.label, raw: true } : msg(c.label));
/** User text that must not go through translation. */
const rawMsg = (s: string): Msg => ({ en: s, raw: true });

/** A custom check's condition in words, translatable: "Total in CHF is above 50'000". */
export const conditionMsg = (c: Condition): Msg =>
  msg(opTemplate(c.op, fieldKind(c.field)), { field: msg(fieldLabel(c.field)), value: c.op === "eq" && fieldKind(c.field) === "bool" ? msg(valueText(c)) : valueText(c) });

/** VAT in this data is 8.1% at most; anything clearly above means the total does not follow from the subtotal. */
const MAX_VAT = 0.0815;
/** Swiss VAT rates. A total that is the subtotal plus one of them, to the centime, is shown with its arithmetic. */
const VAT_RATES = [0.081, 0.038, 0.026, 0] as const;
/** Rounding slack, in currency units. */
const CENT = 0.011;
/** Slack for subtotal + printed VAT = total: VAT lines are rounded one by one. */
const VAT_SUM_SLACK = 0.05;
const pctText = (r: number) => `${(r * 100).toFixed(1)}%`;

/**
 * The checks. On the 400 train invoices every failing check goes with a refused invoice. Comparing
 * subtotal + printed VAT with the total (needs `diag`) explains the 13 refusals the others miss.
 */
export function runChecks(f: Flat, diag?: DocDiag, policy: Policy = DEFAULT_POLICY): DocCheck[] {
  const v = f.uid ? VENDOR_BY_UID.get(f.uid) : undefined;
  const out: DocCheck[] = [];
  const add = (key: DocCheckKey, label: string, st: DocCheck["st"], detailMsg: Msg, shortMsg: Msg = msg("")) =>
    out.push({ key, label, st, detail: say(detailMsg), short: say(shortMsg), detailMsg, shortMsg });

  if (!f.uid) add("vendor", "Vendor not found", "fail", msg("The invoice has no company number (UID), so we can't tell which vendor sent it."), msg("No UID on the invoice"));
  else if (!v) add("vendor", "Vendor not found", "fail", msg("No vendor in the database has the UID {uid}.", { uid: f.uid }), msg("Unknown vendor"));
  else add("vendor", "Vendor is on file", "pass", msg("{id}, matched by UID {uid}.", { id: vendorId(v.vendor_key), uid: f.uid }));

  const bl = (f.uid && BL_UID.get(f.uid)) || (f.iban && BL_IBAN.get(f.iban)) || null;
  const blName = !bl && f.name ? BL_NAME.get(nameKey(f.name)) : undefined;
  if (bl) add("blacklist", "On the blacklist", "fail", msg("{name} is listed: {reason}.", { name: bl.name, reason: plain(bl.reason) }), msg("Blacklisted: {reason}", { reason: plain(bl.reason) }));
  else if (blName)
    add(
      "blacklist",
      "Name is on the blacklist",
      "fail",
      msg(
        "The name matches blacklisted {name} ({uid}): {reason}. The UID and IBAN on this invoice are different, which is how a fake-invoice campaign looks.",
        { name: blName.name, uid: blName.uid, reason: plain(blName.reason) },
      ),
      msg("Name on the blacklist: {reason}", { reason: plain(blName.reason) }),
    );
  else add("blacklist", "Not on the blacklist", "pass", msg("Neither the name, the UID nor the IBAN is listed."));

  if (!f.iban) add("iban", "IBAN missing", "fail", msg("No IBAN on the invoice."), msg("No IBAN on the invoice"));
  else if (!ibanValid(f.iban))
    add("iban", "IBAN is invalid", "fail", msg("{iban} fails the IBAN length or checksum: a digit is wrong, missing or was misread.", { iban: shortIban(f.iban) }), msg("IBAN fails its checksum"));
  else if (v?.iban && v.iban !== f.iban)
    add("iban", "IBAN differs from the one on file", "fail", msg("Invoice {iban}, on file {onFile}.", { iban: shortIban(f.iban), onFile: shortIban(v.iban) }), msg("IBAN differs from the one on file"));
  else add("iban", "IBAN is valid and on file", "pass", v?.iban ? msg("Checksum correct, same IBAN as on file.") : msg("Checksum correct. No IBAN on file for this vendor to compare with."));

  const ref = f.reference ? f.reference.replace(/\s/g, "").toUpperCase() : "";
  const qrIban = !!f.iban && isQrIban(f.iban);
  const isQrr = /^\d{27}$/.test(ref);
  if (ref && !qrRefValid(ref))
    add(
      "reference",
      "Payment reference is invalid",
      "fail",
      msg("Reference {ref} fails its checksum (RF mod-97 or 27-digit QR mod-10): a digit is wrong or was misread.", { ref }),
      msg("Payment reference fails its checksum"),
    );
  else if (qrIban && !isQrr)
    add("reference", "QR reference missing", "fail", msg("The IBAN is a Swiss QR-IBAN, which only takes a 27-digit QR reference. The bank would reject this payment."), msg("QR-IBAN without a QR reference"));
  else if (isQrr && f.iban && !qrIban)
    add("reference", "Reference doesn't fit the IBAN", "fail", msg("A 27-digit QR reference only works with a QR-IBAN, and this IBAN is not one. The bank would reject this payment."), msg("QR reference with a plain IBAN"));
  else
    add(
      "reference",
      "Payment reference fits the IBAN",
      "pass",
      msg(!ref ? "No reference, plain IBAN payment." : isQrr ? "27-digit QR reference, checksum correct." : "RF creditor reference, checksum correct."),
    );

  const dup = v && f.number ? PAID.get(`${v.vendor_key}|${f.number}`) : undefined;
  if (!v) add("duplicate", "Earlier payments not checked", "skip", msg("Not run: no vendor record to look up payments for."));
  else if (dup)
    add(
      "duplicate",
      "Already paid",
      "fail",
      msg("Invoice {number} was paid on {date}, {amount}.", { number: dup.invoice_number, date: dmy(dup.paid_on), amount: `${dup.currency} ${fmt(dup.total)}` }),
      msg("Already paid on {date}", { date: dmy(dup.paid_on) }),
    );
  else add("duplicate", "Not paid before", "pass", msg("No earlier payment with this invoice number."));

  if (!f.number && !f.total) add("complete", "Number and total missing", "fail", msg("Missing on the invoice: invoice number and total."), msg("No invoice number or total"));
  else if (!f.total) add("complete", "Total missing", "fail", msg("Missing on the invoice: total."), msg("No total"));
  else if (!f.number) add("complete", "Invoice number missing", "fail", msg("Missing on the invoice: invoice number."), msg("No invoice number"));
  else add("complete", "Number and total are there", "pass", msg("Both were read."));

  if (!f.issued_on || !f.due_on) add("dates", "Dates not checked", "skip", msg("Not run: issue or due date missing."));
  else if (f.due_on < f.issued_on)
    add("dates", "Due before it was issued", "fail", msg("Due {due}, before the issue date {issued}.", { due: dmy(f.due_on), issued: dmy(f.issued_on) }), msg("Due before it was issued"));
  else add("dates", "Due date after the issue date", "pass", msg("Issued {issued}, due {due}.", { issued: dmy(f.issued_on), due: dmy(f.due_on) }));

  const sub = f.subtotal == null ? null : Number(f.subtotal);
  const tot = f.total == null ? null : Number(f.total);
  if (sub == null || tot == null || sub <= 0) add("amounts", "Total not checked", "skip", msg("Not run: subtotal or total missing."));
  else if (tot < sub - CENT) {
    // VAT is never negative, so a total below the subtotal is a misread or an altered amount.
    add(
      "amounts",
      "Total is below the subtotal",
      "fail",
      msg("Total {total} is {gap} below the subtotal {subtotal}. With VAT the total can only be higher.", { total: fmt(tot), gap: fmt(sub - tot), subtotal: fmt(sub) }),
      msg("Total below the subtotal"),
    );
  } else if (tot > sub * (1 + MAX_VAT)) {
    const pct = Math.round((tot / sub - 1) * 100);
    add(
      "amounts",
      "Total is too high for the subtotal",
      "fail",
      msg("Total {total} is {pct}% above the subtotal {subtotal}. VAT is 8.1% at most.", { total: fmt(tot), pct, subtotal: fmt(sub) }),
      msg("Total {pct}% above the subtotal", { pct }),
    );
  } else if (diag?.vatSum != null && Math.abs(sub + diag.vatSum - tot) > VAT_SUM_SLACK) {
    const gap = tot - sub - diag.vatSum;
    add(
      "amounts",
      "Total doesn't match the printed VAT",
      "fail",
      msg("Subtotal {subtotal} + printed VAT {vat} = {sum}, but the total is {total} ({gap}).", {
        subtotal: fmt(sub),
        vat: fmt(diag.vatSum),
        sum: fmt(sub + diag.vatSum),
        total: fmt(tot),
        gap: `${gap > 0 ? "+" : ""}${fmt(gap)}`,
      }),
      msg("Total ≠ subtotal + printed VAT"),
    );
  } else if (diag?.vatSum != null) {
    add("amounts", "Total follows from the subtotal", "pass", msg("{subtotal} + printed VAT {vat} = {total}.", { subtotal: fmt(sub), vat: fmt(diag.vatSum), total: fmt(tot) }));
  } else {
    const rate = VAT_RATES.find((r) => Math.abs(Math.round(sub * (1 + r) * 100) / 100 - tot) <= CENT);
    const detail =
      rate == null
        ? msg(
            "Subtotal {subtotal}, total {total} (+{pct}). No single VAT rate gives this total, so the invoice mixes rates (2.6% and 8.1%). The VAT lines on the page are not read, so the exact sum is not checked.",
            { subtotal: fmt(sub), total: fmt(tot), pct: pctText(tot / sub - 1) },
          )
        : rate === 0
          ? msg("Subtotal {subtotal} = total {total}, no VAT.", { subtotal: fmt(sub), total: fmt(tot) })
          : msg("{subtotal} + {rate} VAT {vat} = {total}.", { subtotal: fmt(sub), rate: pctText(rate), vat: fmt(tot - sub), total: fmt(tot) });
    add("amounts", "Total follows from the subtotal", "pass", detail);
  }

  return applyPolicy(out, f, v, policy);
}

/** What a custom rule knows about the matched vendor. The vendor master's country is in the JSON, not in `Vendor`. */
export const ruleCtx = (v: Vendor | undefined): RuleCtx => ({ vendor: v && { vendor_key: v.vendor_key, country: (v as Vendor & { country?: string | null }).country ?? null } });

/** Built-in checks turned off become skipped; each enabled custom rule is added as a check. */
function applyPolicy(checks: DocCheck[], f: Flat, v: Vendor | undefined, policy: Policy): DocCheck[] {
  if (!policy.off.length && !policy.rules.length) return checks;
  const off = msg("Turned off in Settings");
  const out = checks.map((c): DocCheck => {
    const b = BUILTIN_CHECKS.find(([k]) => k === c.key);
    return b && policy.off.includes(b[0]) ? { key: c.key, label: b[1], st: "skip", detail: say(off), short: say(off), detailMsg: off, shortMsg: off } : c;
  });
  const ctx = ruleCtx(v);
  for (const r of policy.rules) {
    const res = evalRule(r, f, ctx);
    const message = rawMsg(r.message);
    let st: DocCheck["st"];
    let detailMsg: Msg;
    if (!res.applies) {
      st = "skip";
      detailMsg = msg("Doesn’t apply to this invoice.");
    } else if (res.pass) {
      st = "pass";
      detailMsg = joinMsg([msg("Company check passed"), joinMsg(r.require.map(conditionMsg), "; ")], ": ");
    } else {
      st = "fail";
      detailMsg = joinMsg([message, msg("Not met: {cond}.", { cond: joinMsg(res.unmet.map(conditionMsg), "; ") })], " ");
    }
    const shortMsg = st === "fail" ? message : msg("");
    out.push({ key: `custom:${r.id}`, label: r.name, st, detail: say(detailMsg), short: say(shortMsg), detailMsg, shortMsg, effect: r.effect });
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
  /** What is shown: the answer, or the result of the checks once a value was corrected. A failed custom check makes it Don't pay either way. */
  decision: Disposition;
  rechecked: boolean;
  /** A custom check (company policy) failed: the reason the decision is Don't pay even without a correction. */
  policyHit: boolean;
  /** Train only: the model's decision is not the right one. */
  modelWrong: boolean;
  /** Train only: fields the model read differently from the truth. */
  diffs: DocField[];
  vendor: Vendor | undefined;
}

/** `policy` defaults to the saved settings; pass DEFAULT_POLICY to measure the model with the built-in checks only. */
export function viewOf(rec: DocRecord, split: Split, edits: FlatEdits = {}, policy: Policy = getPolicy()): DocView {
  const model = flatten(rec.model);
  const truth = rec.truth ? flatten(rec.truth) : null;
  const base = truth ?? model;
  const edited = (Object.keys(edits) as DocField[]).filter((k) => edits[k] !== base[k]);
  const flat = { ...base, ...edits } as Flat;
  const checks = runChecks(flat, rec.diag, policy);
  const failing = checks.filter((c) => c.st === "fail");
  const answer = rec.truthDisp ?? rec.modelDisp;
  const rechecked = edited.length > 0;
  const policyHit = failing.some((c) => isCustomKey(c.key));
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
    decision: rechecked ? (failing.length ? "not_pay" : "pay") : policyHit ? "not_pay" : answer,
    rechecked,
    policyHit,
    modelWrong: !!rec.truthDisp && rec.truthDisp !== rec.modelDisp,
    diffs: truth ? DOC_FIELDS.map((d) => d.k).filter((k) => model[k] !== truth[k]) : [],
    vendor: flat.uid ? VENDOR_BY_UID.get(flat.uid) : undefined,
  };
}

/** The failure to lead with: a blacklist hit outranks everything, since it means suspected fraud. */
export const topFailure = (failing: DocCheck[]): DocCheck | undefined => failing.find((c) => c.key === "blacklist") ?? failing[0];

/** The one line that explains the decision, translatable: `say(reasonMsg(v), t)`. */
export function reasonMsg(v: DocView): Msg {
  const top = topFailure(v.failing);
  if (top) return top.shortMsg;
  if (v.decision === "pay") return msg("All checks pass");
  return msg(v.split === "train" ? "Refused, but no database check explains it" : "Model says don’t pay, all database checks pass");
}

/** The one line that explains the decision, in English. */
export const reasonOf = (v: DocView): string => say(reasonMsg(v));

/* ---------- as rows of the inbox ---------- */

/** What the inbox shows beyond the basics. */
export interface DocRowInfo {
  issue: string;
  /** `issue`, translatable. */
  issueMsg: Msg;
  /** Train only: what the model decided, when that is not the right answer. */
  modelSaid: Disposition | null;
  noTotal: boolean;
  due: string | null;
  issued: string | null;
}

/** One invoice as a row of the inbox and the other lists. */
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
  /** Uploaded on this machine, not part of the challenge data. */
  uploaded?: true;
}

/* ---------- risk score ---------- */

export type RiskBand = "High" | "Medium" | "Low";

/**
 * How much attention an invoice needs, 0–100. A hand-weighted sorting aid, not a trained model:
 * two halves, each 0–100, combined as R = max(0.5·M + 0.5·P, 0.85·P, 0.82·M).
 * M (model uncertainty) = 1 − (1 − OCR)(1 − LLM): could the fields have been read wrong?
 * P (payment exposure) = 0.55·due + 0.45·size: how late is it, and how much money is it?
 * A failed check makes it High whatever M and P say: R = 70 + 0.3·R, so it stays ordered within High.
 */
export interface DocRisks {
  score: number;
  band: RiskBand;
  /** The score from M and P alone, before a failed check lifts it into High. */
  raw: number;
  /** The check that lifted the score into High, if one failed. */
  failedCheck: string | null;
  model: number;
  /** OCR extraction risk: low line confidence, rotated lines, missing key fields. */
  mOcr: number;
  /** LLM reasoning risk: printed VAT does not add up, QR code disagrees, guard repairs, parse retry, model vs checks. */
  mLlm: number;
  payment: number;
  /** Due urgency, from the days between TODAY and the due date. */
  pDue: number;
  /** Amount size, log scale from CHF 250 to CHF 600'000. */
  pSize: number;
  ocrNote: string;
  llmNote: string;
  dueNote: string;
  sizeNote: string;
  /** What to do about it, when there is something to do. */
  actionNote: string | null;
  /** The five notes above, translatable: `say(notes.ocr, t)`. `failedCheck` is a check label: `t(failedCheck)`. */
  notes: { ocr: Msg; llm: Msg; due: Msg; size: Msg; action: Msg | null };
}

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
/** Field names in the pipeline telemetry (`qrDiff`, `guard`), as words. */
const PIPELINE_FIELD: Record<string, MsgVar> = {
  uid: "UID",
  iban: "IBAN",
  reference: msg("reference"),
  currency: msg("currency"),
  subtotal: msg("subtotal"),
  total: msg("total"),
  number: msg("number"),
};

export function risksOf(v: DocView, dueDays: number, chf: number, total: number, cur: Currency): DocRisks {
  const d = v.rec.diag;
  const f = v.flat;

  // M, OCR half: how well the page was read.
  const missingKeys = [f.number, f.total, f.iban, f.name].filter((x) => x == null || x === "").length;
  const ocrLowMin = !!d?.scan && d.ocrMin != null && d.ocrMin < 0.72;
  let mOcrFrac: number;
  if (!d?.scan) mOcrFrac = clamp(missingKeys * 0.16, 0, 0.65);
  else {
    const base = clamp((0.92 - (d.ocrMin ?? 0.96)) / 0.45, 0.01, 0.75);
    const low = Math.min(d.ocrLow * 0.1, 0.3);
    const rot = d.ocrRot ? 0.25 : 0;
    const miss = Math.min(missingKeys * 0.22, 0.5);
    mOcrFrac = clamp(base + low + rot + miss, 0.02, 0.98);
  }
  const ocrReasons = [
    ocrLowMin && d?.ocrMin != null ? msg("lowest line confidence {c}", { c: d.ocrMin.toFixed(2) }) : null,
    d && d.ocrLow > 0 ? (d.ocrLow === 1 ? msg("1 low-confidence line") : msg("{n} low-confidence lines", { n: d.ocrLow })) : null,
    d?.ocrRot ? msg("a line read upside down") : null,
    missingKeys > 0 ? (missingKeys === 1 ? msg("1 key field missing") : msg("{n} key fields missing", { n: missingKeys })) : null,
  ].filter(Boolean) as Msg[];

  // M, LLM half: signs the model's answer is off.
  const conflict = (v.failing.length > 0 && v.rec.modelDisp === "pay") || (v.failing.length === 0 && v.rec.modelDisp === "not_pay");
  let mLlmFrac = 0.02;
  if (d && !d.parseOk) mLlmFrac += 0.7;
  if (d?.vatOk === false) mLlmFrac += 0.45;
  if (d && d.qrDiff.length > 0) mLlmFrac += Math.min(0.35 * d.qrDiff.length, 0.6);
  if (d && d.guard.length > 0) mLlmFrac += Math.min(0.28 + 0.08 * (d.guard.length - 1), 0.55);
  if (conflict) mLlmFrac += 0.28;
  mLlmFrac = clamp(mLlmFrac, 0.02, 0.98);
  const fieldList = (keys: readonly string[]) => joinMsg(keys.map((k) => PIPELINE_FIELD[k] ?? k), ", ");
  const llmReasons = [
    d?.vatOk === false ? msg("subtotal + printed VAT ≠ total") : null,
    d && d.qrDiff.length > 0 ? msg("QR code disagrees on {fields}", { fields: fieldList(d.qrDiff) }) : null,
    d && d.guard.length > 0 ? msg("guard repaired {fields}", { fields: fieldList(d.guard) }) : null,
    d && !d.parseOk ? msg("JSON needed a retry") : null,
    conflict ? msg("model said “{decision}”, the checks disagree", { decision: msg(v.rec.modelDisp === "pay" ? "Pay" : "Don’t pay") }) : null,
  ].filter(Boolean) as Msg[];

  const modelFrac = 1 - (1 - mOcrFrac) * (1 - mLlmFrac);

  // P: how late, and how much.
  let pDueFrac: number;
  let dueMsg: Msg;
  const dueIn = (n: number) => (n === 1 ? msg("Due tomorrow") : msg("Due in {n} days", { n }));
  if (!f.due_on) {
    pDueFrac = 0.15;
    dueMsg = msg("No due date");
  } else if (dueDays > 30) {
    pDueFrac = clamp(0.1 - (dueDays - 30) * 0.002, 0.02, 0.1);
    dueMsg = joinMsg([dueIn(dueDays), dmy(f.due_on)], " · ");
  } else if (dueDays > 0) {
    pDueFrac = clamp(0.28 - (dueDays / 30) * 0.18, 0.1, 0.28);
    dueMsg = joinMsg([dueIn(dueDays), dmy(f.due_on)], " · ");
  } else if (dueDays === 0) {
    pDueFrac = 0.34;
    dueMsg = joinMsg([msg("Due today"), dmy(f.due_on)], " · ");
  } else {
    const late = -dueDays;
    pDueFrac = clamp(0.34 + 0.62 * (late / 730) ** 0.75, 0.34, 0.96);
    dueMsg = joinMsg([late === 1 ? msg("1 day overdue") : msg("{n} days overdue", { n: late }), msg("due {date}", { date: dmy(f.due_on) })], " · ");
  }
  const pSizeFrac = clamp((Math.log10(Math.max(chf, 250) / 250) / Math.log10(600000 / 250)) ** 1.45, 0.02, 1);
  const paymentFrac = 0.55 * pDueFrac + 0.45 * pSizeFrac;

  const raw = Math.round(Math.max(0.5 * modelFrac + 0.5 * paymentFrac, 0.85 * paymentFrac, 0.82 * modelFrac) * 100);
  const top = topFailure(v.failing);
  // A failed check is a reason not to pay, so it is always High; 70–100 keeps the order among them.
  const score = top ? Math.round(70 + 0.3 * raw) : raw;
  const pct = (x: number) => Math.round(x * 100);
  const mOcr = pct(mOcrFrac);
  const mLlm = pct(mLlmFrac);

  const ocrMsg = ocrReasons.length ? joinMsg(ocrReasons, " · ") : msg(!d ? "No OCR telemetry" : !d.scan ? "Digital PDF, read from its text layer" : "Scan read cleanly");
  const llmMsg = llmReasons.length ? joinMsg(llmReasons, " · ") : msg(!d ? "No pipeline telemetry" : d.vatOk === true ? "Printed VAT adds up, QR code agrees" : "No disagreement found");
  const sizeMsg = f.total == null ? msg("No total") : joinMsg([cur === "EUR" ? `EUR ${fmt(total)} (≈ CHF ${fmt(chf)})` : `CHF ${fmt(total)}`], "");

  let actionMsg: Msg | null = null;
  if (top)
    actionMsg = f.name
      ? msg("Resolve “{check}” with {vendor} before paying, or keep it blocked.", { check: labelMsg(top), vendor: f.name })
      : msg("Resolve “{check}” with the vendor before paying, or keep it blocked.", { check: labelMsg(top) });
  else if (mOcr >= 25 || mLlm >= 25) actionMsg = msg("Check the fields against the page before approving: {note}.", { note: mOcr >= mLlm ? ocrMsg : llmMsg });

  return {
    score,
    band: score >= 70 ? "High" : score >= 40 ? "Medium" : "Low",
    raw,
    failedCheck: top?.label ?? null,
    model: pct(modelFrac),
    mOcr,
    mLlm,
    payment: pct(paymentFrac),
    pDue: pct(pDueFrac),
    pSize: pct(pSizeFrac),
    ocrNote: say(ocrMsg),
    llmNote: say(llmMsg),
    dueNote: say(dueMsg),
    sizeNote: say(sizeMsg),
    actionNote: actionMsg && say(actionMsg),
    notes: { ocr: ocrMsg, llm: llmMsg, due: dueMsg, size: sizeMsg, action: actionMsg },
  };
}

/** Stands in for a vendor name the invoice does not give. */
export const NO_VENDOR_NAME = "No vendor name";
/** A row's vendor as shown: the stand-in for a missing name is translated, a real name never is. */
export const vendorName = (t: (en: string) => string, vendor: string) => (vendor === NO_VENDOR_NAME ? t(vendor) : vendor);

export function rowOf(v: DocView, status: DocRow["status"] = "open"): DocRow {
  const f = v.flat;
  const total = f.total == null ? 0 : Number(f.total);
  const cur: Currency = f.currency === "EUR" ? "EUR" : "CHF";
  const dueDays = f.due_on ? days(f.due_on) : Number.MAX_SAFE_INTEGER;
  const chf = cur === "EUR" ? total * FX_EUR_CHF : total;
  return {
    id: v.rec.id,
    vendor: f.name ?? NO_VENDOR_NAME,
    vid: v.vendor ? vendorId(v.vendor.vendor_key) : null,
    number: f.number ?? "—",
    cur,
    total,
    decision: v.decision,
    status,
    failed: topFailure(v.failing)?.key ?? null,
    dueDays,
    chf,
    risks: risksOf(v, dueDays, chf, total, cur),
    ds: {
      issue: reasonOf(v),
      issueMsg: reasonMsg(v),
      modelSaid: v.modelWrong ? v.rec.modelDisp : null,
      noTotal: f.total == null,
      due: f.due_on,
      issued: f.issued_on,
    },
    ...(v.split === "upload" ? { uploaded: true as const } : {}),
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
