import type { InvoiceDetail, PaperLabels } from "@/data/invoice-detail";
import { INVOICES } from "@/data/invoices";
import type { Invoice } from "@/lib/types";
import { evaluate, OUTCOME, type Check, type Eval, type Field, type FieldKey, type Outcome } from "./engine";
import { detailOf, labelsOf, type Amounts } from "./logic";
import type { Dec, DetailState, View } from "./store";

/** Everything the panels need about the open invoice (the design's renderVals). */
export interface Ctx {
  S: DetailState;
  inv: Invoice;
  d: InvoiceDetail;
  l: PaperLabels;
  am: Amounts;
  /** The rules engine's result for this invoice and the edits made to it. */
  ev: Eval;
  dc: Dec | null;
  status: "open" | Dec["action"];
  outcome: Outcome;
  tone: (typeof OUTCOME)[Outcome];
  total: number;
  dueIso: string;
  checks: Check[];
  nPass: number;
  nFail: number;
  fields: Field[];
  /** Field the main finding is about. */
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

  const ev = evaluate(inv, S.fx[inv.id]);
  return {
    S,
    inv,
    d: detailOf(inv),
    l: labelsOf(inv),
    am: ev.am,
    ev,
    dc: S.dec[inv.id] || null,
    status: statusOf(inv.id),
    outcome: ev.outcome,
    tone: OUTCOME[ev.outcome],
    total: ev.total,
    dueIso: ev.dueIso,
    checks: ev.checks,
    nPass: ev.checks.filter((c) => c.st === "pass").length,
    nFail: ev.checks.filter((c) => c.st === "fail").length,
    fields: ev.fields,
    ff: ev.focus,
    view,
    isLoading: view === "loading",
    isError: view === "error",
    isNormal: view === "normal",
    order,
    needs,
    nextOpen,
  };
}
