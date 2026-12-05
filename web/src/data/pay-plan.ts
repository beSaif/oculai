import { docsOf, reasonMsg, reasonOf, viewOf, type DocView, type Msg } from "@/lib/dataset";
import { DEFAULT_POLICY } from "@/lib/rules";
import type { Currency } from "@/lib/types";

/**
 * Invoices for the Pay plan and the Overview calendar. Each one is a real train-set
 * invoice, so it opens its own invoice page. The data sets carry due dates before
 * December 2026, so each invoice is given a December due date from the slots below;
 * the slot amounts pick the invoice of the closest amount.
 */
export interface PlanInvoice {
  /** Invoice id in the data set (doc-…). */
  id: string;
  /** Vendor */
  v: string;
  /** Invoice number */
  no: string;
  /** December due date given for the plan. */
  due: string;
  cur: Currency;
  amt: number;
  /** What the checks said. */
  d: "pay" | "stop";
  why: string;
  /** `why` as a template, to show in the reader's language with `say(whyMsg, t)`. */
  whyMsg: Msg;
}

/** December due dates, with the amount and decision each slot looks for. */
const SLOTS: ReadonlyArray<{ due: string; cur: Currency; amt: number; d: PlanInvoice["d"] }> = [
  { due: "2026-12-31", cur: "CHF", amt: 412.3, d: "pay" },
  { due: "2026-12-09", cur: "EUR", amt: 18900, d: "stop" },
  { due: "2026-12-09", cur: "CHF", amt: 2160, d: "pay" },
  { due: "2026-12-29", cur: "CHF", amt: 742.5, d: "stop" },
  { due: "2026-12-30", cur: "CHF", amt: 1289.4, d: "pay" },
  { due: "2026-12-10", cur: "CHF", amt: 3540, d: "stop" },
  { due: "2026-12-03", cur: "CHF", amt: 980, d: "stop" },
  { due: "2026-12-05", cur: "CHF", amt: 12400, d: "stop" },
  { due: "2026-12-20", cur: "CHF", amt: 4872.35, d: "pay" },
  { due: "2026-12-31", cur: "EUR", amt: 2150, d: "pay" },
  { due: "2026-12-27", cur: "CHF", amt: 6215, d: "stop" },
  { due: "2026-12-11", cur: "CHF", amt: 3120.8, d: "pay" },
];

function pickInvoices(): PlanInvoice[] {
  const pool = docsOf("train")
    .map((rec) => viewOf(rec, "train", {}, DEFAULT_POLICY))
    .filter((v): v is DocView => !!v.flat.name && !!v.flat.number && v.flat.total != null && (v.flat.currency === "CHF" || v.flat.currency === "EUR"));
  const used = new Set<string>();
  const out: PlanInvoice[] = [];
  for (const s of SLOTS) {
    const want = s.d === "pay" ? "pay" : "not_pay";
    const fits = (v: DocView, cur: boolean) => !used.has(v.rec.id) && v.decision === want && (!cur || v.flat.currency === s.cur);
    const cands = pool.filter((v) => fits(v, true)).length ? pool.filter((v) => fits(v, true)) : pool.filter((v) => fits(v, false));
    const best = cands.reduce<DocView | undefined>(
      (a, v) => (!a || Math.abs(Number(v.flat.total) - s.amt) < Math.abs(Number(a.flat.total) - s.amt) ? v : a),
      undefined,
    );
    if (!best) continue;
    used.add(best.rec.id);
    const f = best.flat;
    out.push({ id: best.rec.id, v: f.name!, no: f.number!, due: s.due, cur: f.currency as Currency, amt: Number(f.total), d: s.d, why: reasonOf(best), whyMsg: reasonMsg(best) });
  }
  return out;
}

export const PLAN_INVOICES: readonly PlanInvoice[] = pickInvoices();

export const PLAN_HOLIDAYS: ReadonlySet<string> = new Set(["2026-12-25", "2027-01-01"]);

/** The next payment run: the invoices that have to go out by its Friday are paid this week. */
export const PLAN_WEEK = { start: "2026-12-07", end: "2026-12-11" };

export const PLAN_DEFAULTS = {
  /** Reminder, business days before the pay day. */
  lead: 2,
};
