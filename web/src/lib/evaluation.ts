/**
 * The real evaluation, computed from the train set: the model's answers against the known truth.
 * 318 of the 400 train invoices were used to fine-tune the model, so every number is also
 * given for the 82 held-out invoices, which are the honest estimate.
 */
import heldoutJson from "@/data/generated/heldout.json";
import { DOC_FIELDS, docsOf, flatten, runChecks, topFailure, type DocCheckKey, type DocField, type DocRecord, type Disposition } from "./dataset";

const HELDOUT = new Set(heldoutJson as string[]);

export interface Miss {
  id: string;
  vendor: string;
  number: string;
  truth: Disposition;
  model: Disposition;
  heldOut: boolean;
}

export interface EvalSet {
  n: number;
  truthPay: number;
  truthNotPay: number;
  /** Truth pay, model pay. */
  paid: number;
  /** Truth pay, model don't pay: the cheap error. */
  falseBlock: number;
  /** Truth don't pay, model pay: the costly error. */
  falsePay: number;
  /** Truth don't pay, model don't pay. */
  stopped: number;
  /** Per field: how many invoices the model read exactly like the truth. */
  fields: { k: DocField; label: string; exact: number }[];
  /** Invoices with every field exactly right. */
  allFields: number;
}

function score(recs: DocRecord[]): EvalSet {
  const s: EvalSet = {
    n: recs.length,
    truthPay: 0,
    truthNotPay: 0,
    paid: 0,
    falseBlock: 0,
    falsePay: 0,
    stopped: 0,
    fields: [],
    allFields: 0,
  };
  const exact = new Map<DocField, number>(DOC_FIELDS.map((f) => [f.k, 0]));
  for (const r of recs) {
    const t = r.truthDisp!;
    const m = r.modelDisp;
    if (t === "pay") {
      s.truthPay++;
      if (m === "pay") s.paid++;
      else s.falseBlock++;
    } else {
      s.truthNotPay++;
      if (m === "pay") s.falsePay++;
      else s.stopped++;
    }
    const mf = flatten(r.model);
    const tf = flatten(r.truth!);
    let all = true;
    for (const f of DOC_FIELDS) {
      if (mf[f.k] === tf[f.k]) exact.set(f.k, exact.get(f.k)! + 1);
      else all = false;
    }
    if (all) s.allFields++;
  }
  s.fields = DOC_FIELDS.map((f) => ({
    k: f.k,
    label: f.label,
    exact: exact.get(f.k)!,
  }));
  return s;
}

/** The database checks alone, run on what the model read: which refused invoices they catch, and how often they stop a good one. */
export interface CheckCoverage {
  /** Refused invoices with at least one failing check. */
  caught: number;
  /** Refused invoices that pass every check: only the model's reading of the page stops them. */
  modelOnly: number;
  /** Good invoices with a failing check (a check that would block a payable invoice). */
  falseAlarms: number;
  /** Refused invoices caught, by the check the app leads with (a blacklist hit first, else the first that fails). */
  byCheck: { key: DocCheckKey; label: string; n: number }[];
}

function coverage(recs: DocRecord[]): CheckCoverage {
  const by = new Map<DocCheckKey, { label: string; n: number }>();
  const c: CheckCoverage = {
    caught: 0,
    modelOnly: 0,
    falseAlarms: 0,
    byCheck: [],
  };
  for (const r of recs) {
    const failing = runChecks(flatten(r.model), r.diag).filter((x) => x.st === "fail");
    if (r.truthDisp === "pay") {
      if (failing.length) c.falseAlarms++;
      continue;
    }
    if (!failing.length) {
      c.modelOnly++;
      continue;
    }
    c.caught++;
    const first = topFailure(failing)!;
    const e = by.get(first.key) ?? { label: first.label, n: 0 };
    e.n++;
    by.set(first.key, e);
  }
  c.byCheck = [...by].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.n - a.n);
  return c;
}

export interface Evaluation {
  all: EvalSet;
  heldOut: EvalSet;
  checks: CheckCoverage;
  misses: Miss[];
  /** The model's answers on the 200 test invoices (what was submitted). */
  test: { n: number; pay: number; notPay: number };
}

let cache: Evaluation | null = null;

export function evaluation(): Evaluation {
  if (cache) return cache;
  const train = docsOf("train");
  const test = docsOf("test");
  const misses: Miss[] = train
    .filter((r) => r.truthDisp && r.truthDisp !== r.modelDisp)
    .map((r) => ({
      id: r.id,
      vendor: r.truth!.issuer.name ?? "No vendor name",
      number: r.truth!.number ?? "—",
      truth: r.truthDisp!,
      model: r.modelDisp,
      heldOut: HELDOUT.has(r.id),
    }));
  cache = {
    all: score(train),
    heldOut: score(train.filter((r) => HELDOUT.has(r.id))),
    checks: coverage(train),
    misses,
    test: {
      n: test.length,
      pay: test.filter((r) => r.modelDisp === "pay").length,
      notPay: test.filter((r) => r.modelDisp !== "pay").length,
    },
  };
  return cache;
}

export const pct = (n: number, d: number, digits = 1) => (d ? `${((n / d) * 100).toFixed(digits)}%` : "–");
