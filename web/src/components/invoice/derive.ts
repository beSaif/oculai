import type { InvoiceDetail, PaperLabels } from "@/data/invoice-detail";
import { INVOICES } from "@/data/invoices";
import type { Decision, Invoice } from "@/lib/types";
import {
  amounts,
  checksFor,
  detailOf,
  effDecision,
  failField,
  fieldList,
  labelsOf,
  TONE,
  type Amounts,
  type Check,
  type Confirmed,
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

export function derive(inv: Invoice, S: DetailState, view: View): Ctx {
  const statusOf = (id: string) => (S.dec[id] ? S.dec[id].action : "open");
  const needs = INVOICES.filter((x) => statusOf(x.id) === "open");
  const done = INVOICES.filter((x) => statusOf(x.id) !== "open");
  const order = needs.concat(done).map((x) => x.id);
  const nextOpen = needs.find((x) => x.id !== inv.id) || null;

  const d = detailOf(inv);
  const l = labelsOf(inv);
  const am = amounts(inv, d);
  const conf = S.confirmed[inv.id] || null;
  const ed = effDecision(inv, !!conf);
  const checks = checksFor(inv, d, am);
  return {
    S,
    inv,
    d,
    l,
    am,
    conf,
    dc: S.dec[inv.id] || null,
    status: statusOf(inv.id),
    ed,
    tone: TONE[ed],
    total: conf ? conf.total : inv.total,
    dueIso: conf ? conf.dueIso : inv.due,
    checks,
    nPass: checks.filter((c) => c.st === "pass").length,
    nFail: checks.filter((c) => c.st === "fail").length,
    fields: fieldList(inv, d, am, conf),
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
