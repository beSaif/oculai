import type { InvoiceDetail, PaperLabels } from "@/data/invoice-detail";
import { INVOICES } from "@/data/invoices";
import type { Decision, Invoice } from "@/lib/types";
import {
  amounts,
  checksFor,
  detailOf,
  effDecision,
  failField,
  ibanKey,
  isoOf,
  parseAmount,
  fieldList,
  labelsOf,
  TONE,
  type Amounts,
  type Check,
  type Confirmed,
  type Edits,
  type Field,
  type FieldKey,
} from "./logic";
import type { Dec, DetailState, View } from "./store";

/** Everything the panels need about the open invoice (the design's renderVals). */
export interface Ctx {
  S: DetailState;
  inv: Invoice;
  d: InvoiceDetail;
  l: PaperLabels;
  am: Amounts;
  conf: Confirmed | null;
  /** Corrections typed in for this invoice. */
  edits: Edits;
  dc: Dec | null;
  status: "open" | Dec["action"];
  ed: Decision;
  tone: (typeof TONE)[keyof typeof TONE];
  total: number;
  dueIso: string;
  checks: Check[];
  nPass: number;
  nFail: number;
  fields: Field[];
  ff: FieldKey | null;
  view: View;
  isLoading: boolean;
  isError: boolean;
  isNormal: boolean;
  /** Ids in queue order: open first, then decided. */
  order: string[];
  needs: Invoice[];
  nextOpen: Invoice | null;
}

export function derive(raw: Invoice, S: DetailState, view: View): Ctx {
  const edits = S.edits[raw.id] || {};
  const rawD = detailOf(raw);
  // Re-check after a correction: an IBAN corrected to the one on file clears the IBAN check.
  const ibanFixed = raw.failed === "iban" && !!edits.iban && !!rawD.rec && ibanKey(edits.iban) === ibanKey(rawD.rec);
  const inv: Invoice = ibanFixed
    ? { ...raw, failed: null, decision: "pay", reason: "IBAN corrected by a person and now matches the vendor record. All other checks pass." }
    : raw;
  const statusOf = (id: string) => (S.dec[id] ? S.dec[id].action : "open");
  const needs = INVOICES.filter((x) => statusOf(x.id) === "open");
  const done = INVOICES.filter((x) => statusOf(x.id) !== "open");
  const order = needs.concat(done).map((x) => x.id);
  const nextOpen = needs.find((x) => x.id !== inv.id) || null;

  const d = detailOf(inv);
  const l = labelsOf(inv);
  const am = amounts(inv, d);
  const conf = S.confirmed[inv.id] || null;
  // Needs review is settled when a person confirmed or corrected every low-confidence field.
  const lowKeys = Object.keys(d.low || {}) as (keyof Edits)[];
  const lowDone = lowKeys.length > 0 && lowKeys.every((k) => edits[k] != null);
  const ed = effDecision(inv, !!conf || lowDone);
  const editTotal = edits.total_amount != null ? parseAmount(edits.total_amount) : null;
  const editDue = edits.due_date != null ? isoOf(edits.due_date) : null;
  const checks = checksFor(inv, d, am);
  return {
    S,
    inv,
    d,
    l,
    am,
    conf,
    edits,
    dc: S.dec[inv.id] || null,
    status: statusOf(inv.id),
    ed,
    tone: TONE[ed],
    total: editTotal ?? (conf ? conf.total : inv.total),
    dueIso: editDue ?? (conf ? conf.dueIso : inv.due),
    checks,
    nPass: checks.filter((c) => c.st === "pass").length,
    nFail: checks.filter((c) => c.st === "fail").length,
    fields: fieldList(inv, d, am, conf, edits),
    ff: failField(inv),
    view,
    isLoading: view === "loading",
    isError: view === "error",
    isNormal: view === "normal",
    order,
    needs,
    nextOpen,
  };
}
