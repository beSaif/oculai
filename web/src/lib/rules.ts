/**
 * Company policy: which built-in checks run, and the company's own checks ("custom rules").
 * A custom rule is declarative and deterministic: conditions on the invoice's fields, no model.
 * Pure, no React: the checks in `dataset.ts`, the Settings preview and tests all use it.
 */
import { FX_EUR_CHF } from "./constants";
import { days } from "./format";
import type { DocCheckKey, DocField, Flat } from "./dataset";

/* ---------- built-in checks ---------- */

/** The checks `runChecks` always knows, in its order. */
export type BuiltinCheck = "vendor" | "blacklist" | "iban" | "reference" | "duplicate" | "complete" | "dates" | "amounts";

/** [key, label (the check's pass label, already translated), what it checks]. */
export const BUILTIN_CHECKS: ReadonlyArray<readonly [BuiltinCheck, string, string]> = [
  ["vendor", "Vendor is on file", "The UID on the invoice belongs to a vendor in the vendor master."],
  ["blacklist", "Not on the blacklist", "Neither the vendor name, the UID nor the IBAN is on the blacklist."],
  ["iban", "IBAN is valid and on file", "The IBAN passes its checksum and is the one on file for that vendor."],
  ["reference", "Payment reference fits the IBAN", "The reference passes its checksum, and a QR-IBAN comes with a QR reference."],
  ["duplicate", "Not paid before", "No earlier payment to this vendor with the same invoice number."],
  ["complete", "Number and total are there", "The invoice has an invoice number and a total."],
  ["dates", "Due date after the issue date", "The due date is not before the issue date."],
  ["amounts", "Total follows from the subtotal", "The total is the subtotal plus VAT (8.1% at most, or the printed VAT lines)."],
];

/* ---------- custom rules ---------- */

export type DerivedField = "total_chf" | "days_to_due" | "days_issue_to_due" | "iban_country" | "vendor_known" | "vendor_country";
export type RuleField = DocField | DerivedField;
export type RuleOp = "eq" | "neq" | "gt" | "lt" | "between" | "in" | "not_in" | "contains" | "matches" | "empty" | "not_empty";
export type RuleValue = string | number | boolean | ReadonlyArray<string | number>;

export interface Condition {
  field: RuleField;
  op: RuleOp;
  /** A number for gt/lt, [min, max] for between, a list for in/not_in, a pattern for matches; none for empty/not_empty. */
  value?: RuleValue;
}

export type RuleEffect = "block" | "review";

export interface CustomRule {
  id: string;
  name: string;
  enabled: boolean;
  /** Every vendor, or only these vendor keys (vendor master). */
  scope: "all" | number[];
  /** The rule applies only when all of these hold. Empty: always. */
  when: Condition[];
  /** The invoice passes when all of these hold. */
  require: Condition[];
  effect: RuleEffect;
  /** What the person sees when the rule fails. Shown as written, never translated. */
  message: string;
}

/** What a check run needs to know about the company's settings. */
export interface Policy {
  /** Built-in checks turned off: they are reported as skipped. */
  off: readonly BuiltinCheck[];
  /** Enabled custom rules only. */
  rules: readonly CustomRule[];
}

/** Every built-in check on, no custom rules: how the model is measured. */
export const DEFAULT_POLICY: Policy = { off: [], rules: [] };

export const isCustomKey = (k: DocCheckKey): k is `custom:${string}` => k.startsWith("custom:");

export type FieldKind = "number" | "date" | "text" | "bool";

/** [field, label, kind]. DOC_FIELDS labels are reused (already translated). */
export const RULE_FIELDS: ReadonlyArray<readonly [RuleField, string, FieldKind]> = [
  ["name", "Vendor", "text"],
  ["uid", "UID", "text"],
  ["street", "Street", "text"],
  ["house_number", "House number", "text"],
  ["zip", "ZIP", "text"],
  ["city", "City", "text"],
  ["country", "Country", "text"],
  ["number", "Invoice number", "text"],
  ["issued_on", "Invoice date", "date"],
  ["due_on", "Due date", "date"],
  ["currency", "Currency", "text"],
  ["subtotal", "Subtotal", "number"],
  ["total", "Total", "number"],
  ["iban", "IBAN", "text"],
  ["reference", "Reference", "text"],
  ["total_chf", "Total in CHF", "number"],
  ["days_to_due", "Days until due", "number"],
  ["days_issue_to_due", "Payment term in days", "number"],
  ["iban_country", "IBAN country", "text"],
  ["vendor_known", "Vendor is in the vendor master", "bool"],
  ["vendor_country", "Vendor country", "text"],
];
const FIELD = new Map(RULE_FIELDS.map(([k, label, kind]) => [k, { label, kind }]));
export const fieldKind = (f: RuleField): FieldKind => FIELD.get(f)?.kind ?? "text";
export const fieldLabel = (f: RuleField): string => FIELD.get(f)?.label ?? f;

/** [op, English template, the field kinds it works on]. `{field}` and `{value}` are filled in. */
export const RULE_OPS: ReadonlyArray<readonly [RuleOp, string, readonly FieldKind[]]> = [
  ["eq", "{field} is {value}", ["number", "date", "text", "bool"]],
  ["neq", "{field} is not {value}", ["number", "date", "text"]],
  ["gt", "{field} is above {value}", ["number"]],
  ["lt", "{field} is below {value}", ["number"]],
  ["gt", "{field} is after {value}", ["date"]],
  ["lt", "{field} is before {value}", ["date"]],
  ["between", "{field} is between {value}", ["number", "date"]],
  ["in", "{field} is one of {value}", ["text"]],
  ["not_in", "{field} is none of {value}", ["text"]],
  ["contains", "{field} contains {value}", ["text"]],
  ["matches", "{field} matches the pattern {value}", ["text"]],
  ["empty", "{field} is missing", ["number", "date", "text"]],
  ["not_empty", "{field} is there", ["number", "date", "text"]],
];
export const opsFor = (kind: FieldKind) => RULE_OPS.filter(([, , kinds]) => kinds.includes(kind));
export const opTemplate = (op: RuleOp, kind: FieldKind) => opsFor(kind).find(([o]) => o === op)?.[1] ?? RULE_OPS.find(([o]) => o === op)![1];
export const NUMERIC_OPS: readonly RuleOp[] = ["gt", "lt", "between"];

/* ---------- evaluation ---------- */

/** What a rule needs besides the invoice: the vendor it was matched to, if any. */
export interface RuleCtx {
  vendor?: { vendor_key: number; country?: string | null };
}

type Val = string | number | boolean | null;

/** A field's value on an invoice: numbers for amounts and day counts, ISO strings for dates, upper-cased codes. */
export function fieldValue(f: Flat, field: RuleField, ctx: RuleCtx): Val {
  switch (field) {
    case "subtotal":
    case "total":
      return f[field] == null ? null : Number(f[field]);
    case "total_chf":
      return f.total == null ? null : Number(f.total) * (f.currency === "EUR" ? FX_EUR_CHF : 1);
    case "days_to_due":
      return f.due_on ? days(f.due_on) : null;
    case "days_issue_to_due":
      return f.due_on && f.issued_on ? days(f.due_on) - days(f.issued_on) : null;
    case "iban_country":
      return f.iban ? f.iban.slice(0, 2).toUpperCase() : null;
    case "vendor_known":
      return !!ctx.vendor;
    case "vendor_country":
      // The vendor master's country when it has one, else the country printed on the invoice.
      return (ctx.vendor?.country || f.country || null)?.toUpperCase() ?? null;
    case "iban":
      return f.iban ? f.iban.replace(/\s/g, "").toUpperCase() : null;
    default:
      return f[field] ?? null;
  }
}

/** "29.12.2026" or "2026-12-29" → "2026-12-29"; null when it is neither. */
export function isoDate(s: string): string | null {
  const t = s.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

/** "12'400.50", "12 400,5" → 12400.5; NaN when it is not a number. */
export function num(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return NaN;
  const s = v.replace(/['’\s]/g, "").replace(",", ".");
  return /^-?\d*\.?\d+$/.test(s) ? Number(s) : NaN;
}

const list = (v: RuleValue | undefined): string[] =>
  (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : v == null ? [] : [v]).map((x) => String(x).trim()).filter(Boolean);
const norm = (s: string) => s.trim().toLocaleLowerCase("de-CH");

/** A comparable form of the condition's value for a field of this kind. */
function scalar(kind: FieldKind, v: unknown): number | string | boolean | null {
  if (kind === "number") {
    const n = num(v);
    return isNaN(n) ? null : n;
  }
  if (kind === "date") return typeof v === "string" ? isoDate(v) : null;
  if (kind === "bool") return v === true || v === "true" || v === "yes";
  return v == null ? null : String(v);
}

/** Does the condition hold on this invoice? A missing value fails every test except "missing", "is not" and "none of". */
export function holds(c: Condition, f: Flat, ctx: RuleCtx): boolean {
  const kind = fieldKind(c.field);
  const x = fieldValue(f, c.field, ctx);
  const missing = x == null || x === "";
  if (c.op === "empty") return missing;
  if (c.op === "not_empty") return !missing;
  if (missing) return c.op === "neq" || c.op === "not_in";
  switch (c.op) {
    case "eq":
    case "neq": {
      const y = scalar(kind, c.value);
      const same = kind === "text" ? norm(String(x)) === norm(String(y ?? "")) : kind === "number" ? y != null && Math.abs((x as number) - (y as number)) < 0.005 : x === y;
      return c.op === "eq" ? same : !same;
    }
    case "gt":
    case "lt": {
      const y = scalar(kind, c.value);
      if (y == null) return false;
      return c.op === "gt" ? x > y : x < y;
    }
    case "between": {
      const [a, b] = Array.isArray(c.value) ? c.value : [];
      const lo = scalar(kind, a);
      const hi = scalar(kind, b);
      if (lo == null || hi == null) return false;
      return x >= lo && x <= hi;
    }
    case "in":
    case "not_in": {
      const hit = list(c.value).some((y) => norm(y) === norm(String(x)));
      return c.op === "in" ? hit : !hit;
    }
    case "contains":
      return norm(String(x)).includes(norm(String(c.value ?? "")));
    case "matches":
      try {
        return new RegExp(String(c.value ?? ""), "i").test(String(x));
      } catch {
        return false;
      }
  }
  return false;
}

export interface RuleResult {
  applies: boolean;
  pass: boolean;
  /** The `require` conditions that do not hold. */
  unmet: Condition[];
}

export function evalRule(r: CustomRule, f: Flat, ctx: RuleCtx): RuleResult {
  const inScope = r.scope === "all" || (!!ctx.vendor && r.scope.includes(ctx.vendor.vendor_key));
  // A value the check needs is not on the invoice: skip it. The built-in checks already report missing fields.
  const absent = (c: Condition) => c.op !== "empty" && c.op !== "not_empty" && (fieldValue(f, c.field, ctx) ?? "") === "";
  if (!inScope || !r.when.every((c) => holds(c, f, ctx)) || r.require.some(absent)) return { applies: false, pass: true, unmet: [] };
  const unmet = r.require.filter((c) => !holds(c, f, ctx));
  return { applies: true, pass: unmet.length === 0, unmet };
}

/* ---------- describing a condition ---------- */

const fmtNum = (n: number) => {
  const [a, b] = Math.abs(n).toFixed(2).split(".");
  return (n < 0 ? "-" : "") + a.replace(/\B(?=(\d{3})+(?!\d))/g, "'") + (b === "00" ? "" : "." + b);
};
const dmyOf = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

/** The condition's value as a person reads it: 50'000, 01.12.2026, CHF, EUR. */
export function valueText(c: Condition): string {
  const kind = fieldKind(c.field);
  const one = (v: unknown) => {
    const s = scalar(kind, v);
    if (s == null) return String(v ?? "");
    if (typeof s === "number") return fmtNum(s);
    if (typeof s === "boolean") return s ? "yes" : "no";
    return kind === "date" ? dmyOf(s) : s;
  };
  if (c.op === "between" && Array.isArray(c.value)) return `${one(c.value[0])} – ${one(c.value[1])}`;
  if (c.op === "in" || c.op === "not_in") return list(c.value).join(", ");
  if (c.op === "matches") return `/${String(c.value ?? "")}/`;
  return one(c.value);
}

/* ---------- validation ---------- */

/** What is wrong with a condition, in English (translatable); null when it is fine. */
export function conditionError(c: Condition): string | null {
  const kind = fieldKind(c.field);
  if (!FIELD.has(c.field)) return "Pick a field.";
  if (!opsFor(kind).some(([o]) => o === c.op)) return "This test doesn't work on this field.";
  if (c.op === "empty" || c.op === "not_empty") return null;
  if (kind === "bool") return null;
  if (c.op === "between") {
    const [a, b] = Array.isArray(c.value) ? c.value : [];
    if (kind === "date") return isoDate(String(a ?? "")) && isoDate(String(b ?? "")) ? null : "Enter both dates as dd.mm.yyyy.";
    const lo = num(a);
    const hi = num(b);
    if (isNaN(lo) || isNaN(hi)) return "Enter two numbers.";
    return lo <= hi ? null : "First number is above the second.";
  }
  if (kind === "number") return isNaN(num(c.value)) ? "Enter a number." : null;
  if (kind === "date") return isoDate(String(c.value ?? "")) ? null : "Enter the date as dd.mm.yyyy.";
  if (c.op === "in" || c.op === "not_in") return list(c.value).length ? null : "Enter at least one value.";
  if (c.op === "matches") {
    if (!String(c.value ?? "")) return "Enter a pattern.";
    try {
      new RegExp(String(c.value));
      return null;
    } catch {
      return "Not a valid pattern.";
    }
  }
  return String(c.value ?? "").trim() ? null : "Enter a value.";
}

/** Every problem with a rule, in English (translatable). Empty when it can be saved. */
export function ruleErrors(r: CustomRule): string[] {
  const out: string[] = [];
  if (!r.name.trim()) out.push("Give the check a name.");
  if (!r.require.length) out.push("Add at least one condition.");
  if (!r.message.trim()) out.push("Write a message.");
  if (Array.isArray(r.scope) && !r.scope.length) out.push("Pick at least one vendor.");
  if ([...r.when, ...r.require].some((c) => conditionError(c))) out.push("Fix the conditions marked in red.");
  return out;
}

/* ---------- import and export ---------- */

const FIELDS = new Set<string>(RULE_FIELDS.map(([k]) => k));
const OPS = new Set<string>(RULE_OPS.map(([o]) => o));

function parseCondition(x: unknown): Condition | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.field !== "string" || !FIELDS.has(o.field) || typeof o.op !== "string" || !OPS.has(o.op)) return null;
  const v = o.value;
  const okValue =
    v === undefined || typeof v === "string" || typeof v === "number" || typeof v === "boolean" || (Array.isArray(v) && v.every((y) => typeof y === "string" || typeof y === "number"));
  return okValue ? { field: o.field as RuleField, op: o.op as RuleOp, ...(v === undefined ? {} : { value: v as RuleValue }) } : null;
}

/** Why a rules file can't be imported: an English template (translatable) and its values. */
export class RuleFileError extends Error {
  constructor(
    readonly en: string,
    readonly vars?: Record<string, number>,
  ) {
    super(en);
  }
}

/** Reads rules from an exported file. Throws a RuleFileError when the file is not usable. */
export function parseRules(text: string): CustomRule[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new RuleFileError("The file is not JSON.");
  }
  const arr = Array.isArray(data) ? data : data && typeof data === "object" ? (data as { rules?: unknown }).rules : null;
  if (!Array.isArray(arr)) throw new RuleFileError("No list of checks found in the file.");
  return arr.map((x, i) => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const conds = (v: unknown) => (Array.isArray(v) ? v.map(parseCondition) : v == null ? [] : [null]);
    const when = conds(o.when);
    const require = conds(o.require);
    const scope = o.scope === "all" || o.scope == null ? "all" : Array.isArray(o.scope) && o.scope.every((k) => Number.isInteger(k)) ? (o.scope as number[]) : null;
    const r = {
      id: typeof o.id === "string" && o.id ? o.id : newRuleId(),
      name: typeof o.name === "string" ? o.name : "",
      enabled: o.enabled !== false,
      scope,
      when,
      require,
      effect: o.effect === "review" ? "review" : o.effect === "block" ? "block" : null,
      message: typeof o.message === "string" ? o.message : "",
    };
    if (!r.scope || !r.effect || r.when.includes(null) || r.require.includes(null) || ruleErrors(r as CustomRule).length)
      throw new RuleFileError("Check {n} in the file is not valid.", { n: i + 1 });
    return r as CustomRule;
  });
}

export const exportRules = (rules: readonly CustomRule[]) => JSON.stringify({ version: 1, rules }, null, 2);

export const newRuleId = () => Math.random().toString(36).slice(2, 10);
