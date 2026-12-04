import { docsOf, flatten, ibanValid, type Disposition, type DocView } from "./dataset";
import { fmt } from "./format";

/**
 * How sure we are that an invoice should be paid, 0..1, and what a person's changes to it teach.
 *
 * One dial, two answers: at or above 50% the invoice is Pay, below it Don't pay. The number shown is the
 * confidence in that answer (99% Pay, 69% Don't pay). There is no third "review" answer.
 *
 * The data has no OCR or model probabilities yet, so the model's confidence is a first, simple version:
 * start at 99% and take points off for what makes the answer less certain. Swap `modelConfidence` for the
 * backend's calibrated score when it exists.
 */

/** At or above: Pay. Below: Don't pay. */
export const CUT = 0.5;

export interface Deduction {
  label: string;
  /** Points taken off, 0..1. */
  pts: number;
}

const KEY_FIELDS = [
  ["name", "vendor name"],
  ["uid", "UID"],
  ["number", "invoice number"],
  ["issued_on", "invoice date"],
  ["total", "total"],
  ["iban", "IBAN"],
] as const;

/** Confidence in the answer the invoice has now (`v.decision`), and what lowered it. */
export function modelConfidence(v: DocView): { score: number; deductions: Deduction[] } {
  const failing = v.checks.filter((c) => c.st === "fail").length;
  // A refusal backed by a failing database check is as sure as it gets: the check is the reason.
  if (v.decision === "not_pay" && failing > 0) return { score: 0.99, deductions: [] };

  const f = v.model;
  const out: Deduction[] = [];
  for (const [k, label] of KEY_FIELDS) if (f[k] == null) out.push({ label: `No ${label} read`, pts: 0.12 });
  if (f.iban && !ibanValid(f.iban)) out.push({ label: "IBAN fails its checksum", pts: 0.15 });
  if (f.uid && !/^CHE-\d{3}\.\d{3}\.\d{3}$/.test(f.uid)) out.push({ label: "UID has an unusual format", pts: 0.1 });
  if (f.subtotal && f.total && Number(f.total) < Number(f.subtotal)) out.push({ label: "Total is below the subtotal", pts: 0.1 });
  if (v.decision === "not_pay") out.push({ label: "No check explains the refusal", pts: 0.3 });
  if (v.decision === "pay" && failing > 0) out.push({ label: "Pay, but a check fails", pts: 0.3 });

  out.sort((a, b) => b.pts - a.pts);
  const score = Math.max(0.51, Math.min(0.99, 0.99 - out.reduce((s, d) => s + d.pts, 0)));
  return { score, deductions: out };
}

/* ---------- learning from a person's changes ---------- */

/** Why a person moved the dial. Each reason decides which other invoices the change applies to. */
export type ReasonKey = "iban" | "amount" | "unknown_vendor" | "reading" | "vendor";
export const REASON_LABEL: Record<ReasonKey, string> = {
  iban: "IBAN",
  amount: "Amount",
  unknown_vendor: "Unknown vendor",
  reading: "Bad reading",
  vendor: "Vendor",
};

/** A person's change, kept as a rule for other invoices. */
export interface Rule {
  src: string;
  srcLabel: string;
  reason: ReasonKey;
  /** How far they moved the chance of paying (negative = toward Don't pay). */
  delta: number;
  vendorKey: string;
  vendorName: string;
  iban: string | null;
  total: number | null;
  currency: string | null;
  reading: string | null;
}

export const vendorKeyOf = (v: DocView) => (v.vendor ? `v${v.vendor.vendor_key}` : `n:${(v.model.name ?? "").toLowerCase()}`);

/** The usual total for a vendor: the median of the model's totals on its invoices in the same set. */
function vendorMedian(v: DocView): number | null {
  const key = vendorKeyOf(v);
  const totals = docsOf(v.split)
    .filter((r) => r.id !== v.rec.id)
    .map((r) => flatten(r.model))
    .filter((f) => (v.vendor ? f.uid === v.model.uid : (f.name ?? "").toLowerCase() === key.slice(2)) && f.total != null)
    .map((f) => Number(f.total))
    .sort((a, b) => a - b);
  return totals.length ? totals[Math.floor(totals.length / 2)] : null;
}

/** Infers the likely reason behind a move toward Don't pay (or Pay) from the invoice's own signals, most likely first. */
export function inferReasons(v: DocView, deductions: Deduction[], towardNotPay: boolean): { key: ReasonKey; why: string }[] {
  const out: { key: ReasonKey; why: string }[] = [];
  if (towardNotPay) {
    if (!v.vendor) out.push({ key: "unknown_vendor", why: "Vendor is not in the company database" });
    const ibanCheck = v.checks.find((c) => c.key === "iban");
    if (ibanCheck?.st === "fail") out.push({ key: "iban", why: ibanCheck.short });
    if (deductions[0] && deductions[0].label.startsWith("No ")) out.push({ key: "reading", why: deductions[0].label });
    const med = vendorMedian(v);
    const tot = v.model.total == null ? null : Number(v.model.total);
    if (med && tot && tot > med * 1.5) out.push({ key: "amount", why: `${Math.round(tot / med)}× this vendor's usual total` });
  }
  const all: ReasonKey[] = ["vendor", "amount", "iban", "unknown_vendor", "reading"];
  for (const k of all) {
    if (out.some((o) => o.key === k)) continue;
    if (k === "unknown_vendor" && v.vendor) continue;
    if (k === "reading" && !deductions[0]) continue;
    if (k === "iban" && !v.model.iban) continue;
    out.push({ key: k, why: "" });
  }
  return out;
}

export function makeRule(v: DocView, delta: number, reason: ReasonKey, deductions: Deduction[]): Rule {
  const f = v.model;
  return {
    src: v.rec.id,
    srcLabel: `${f.name ?? "No vendor name"} · ${f.number ?? "no number"}`,
    reason,
    delta,
    vendorKey: vendorKeyOf(v),
    vendorName: f.name ?? "this vendor",
    iban: f.iban,
    total: f.total == null ? null : Number(f.total),
    currency: f.currency,
    reading: deductions[0]?.label ?? null,
  };
}

/** Which invoices a rule covers, in words. */
export function ruleScope(r: Rule): string {
  switch (r.reason) {
    case "vendor":
      return `${r.vendorName} invoices`;
    case "iban":
      return `IBAN …${(r.iban ?? "").slice(-4)}`;
    case "amount":
      return `${r.currency ?? ""} ${fmt(Math.round((r.total ?? 0) * 0.9)).replace(/\.00$/, "")} or more`;
    case "unknown_vendor":
      return "Unknown vendors";
    case "reading":
      return r.reading ?? "Same reading problem";
  }
}

function applies(r: Rule, v: DocView, deductions: Deduction[]): boolean {
  if (r.src === v.rec.id) return false;
  const f = v.model;
  switch (r.reason) {
    case "vendor":
      return vendorKeyOf(v) === r.vendorKey;
    case "iban":
      return !!f.iban && f.iban === r.iban;
    case "amount":
      return r.total != null && f.total != null && f.currency === r.currency && Number(f.total) >= r.total * 0.9;
    case "unknown_vendor":
      return !v.vendor;
    case "reading":
      return !!r.reading && deductions.some((d) => d.label === r.reading);
  }
}

export interface Confidence {
  /** Chance it should be paid, 0..1, as shown on the dial. */
  pay: number;
  /** The same before any person or learning. */
  model: number;
  /** Pay at or above the cut, else Don't pay. */
  decision: Disposition;
  /** Confidence in that decision, 0.5..1. */
  conf: number;
  deductions: Deduction[];
  /** Set when a person moved this invoice's dial. */
  mine: number | null;
  /** Rules from earlier changes that apply to this invoice, and their average effect. */
  learned: { delta: number; rules: Rule[] } | null;
  /** The decision is not the one the invoice had before the person or the learning moved it. */
  flipped: boolean;
}

const clamp = (x: number) => Math.max(0.01, Math.min(0.99, x));

export function confidenceOf(v: DocView, mine: Record<string, number>, rules: Record<string, Rule>): Confidence {
  const { score, deductions } = modelConfidence(v);
  const model = v.decision === "pay" ? score : 1 - score;
  const own = mine[v.rec.id] ?? null;
  const hits = own != null ? [] : Object.values(rules).filter((r) => applies(r, v, deductions));
  const delta = hits.length ? hits.reduce((s, r) => s + r.delta, 0) / hits.length : 0;
  const pay = own ?? clamp(model + delta);
  const decision: Disposition = pay >= CUT ? "pay" : "not_pay";
  return {
    pay,
    model,
    decision,
    conf: Math.max(pay, 1 - pay),
    deductions,
    mine: own,
    learned: hits.length ? { delta, rules: hits } : null,
    flipped: decision !== v.decision,
  };
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;
export const signedPct = (d: number) => `${d >= 0 ? "+" : "−"}${Math.abs(Math.round(d * 100))}%`;
