import { docsOf, reviewOrder, rowOf, viewOf, type DocCheckKey, type DocRow, type DocView } from "@/lib/dataset";
import { statusOf, type DatasetState } from "@/lib/dataset-store";

/** Why an invoice is held back: its first failing check, or none when no check explains it. */
export type ReasonKey = DocCheckKey | "none";

const REASON_LABEL: Record<DocCheckKey, string> = {
  vendor: "Vendor not in the company database",
  blacklist: "Vendor on the blacklist",
  iban: "IBAN wrong, missing or not the one on file",
  duplicate: "Already paid before",
  complete: "Invoice number or total missing",
  amounts: "Total does not follow from the subtotal",
};

export interface Item {
  v: DocView;
  row: DocRow;
}

export interface Money {
  n: number;
  chf: number;
  /** Sum of the CHF invoices, in CHF. */
  chfOnly: number;
  /** Sum of the EUR invoices, in EUR. */
  eur: number;
}

export interface Reason {
  key: ReasonKey;
  label: string;
  n: number;
  chf: number;
  /** Largest invoice with this reason, to open as an example. */
  top: Item;
}

export interface Period {
  key: string;
  label: string;
  long: string;
  pay: number;
  not: number;
}

export interface ModelStats {
  wrong: number;
  /** Said pay where the right answer is don't pay: would have paid it. */
  wouldPay: number;
  /** Said don't pay where the right answer is pay. */
  wouldBlock: number;
  /** Invoices where the model read at least one field differently from the truth. */
  misread: number;
}

export interface Overview {
  total: number;
  open: Item[];
  released: Item[];
  blocked: Item[];
  /** All invoices of the data set, by decision. */
  pay: Money;
  not: Money;
  /** Open invoices only, by decision. */
  openPay: Money;
  openNot: Money;
  reasons: Reason[];
  /** Open Don't-pay invoices, largest (in CHF) first. */
  largestNot: Item[];
  periods: Period[];
  undated: number;
  model: ModelStats | null;
  /** First open invoice in review order. */
  nextId: string | null;
}

function money(items: Item[]): Money {
  const m: Money = { n: items.length, chf: 0, chfOnly: 0, eur: 0 };
  for (const { row } of items) {
    m.chf += row.chf;
    if (row.cur === "EUR") m.eur += row.total;
    else m.chfOnly += row.total;
  }
  return m;
}

export function reasonKey(v: DocView): ReasonKey {
  return v.failing[0]?.key ?? "none";
}

export function reasonLabel(key: ReasonKey, split: DocView["split"]): string {
  if (key !== "none") return REASON_LABEL[key];
  return split === "train" ? "Refused, but no database check explains it" : "Model says don't pay, every check passes";
}

const quarterOf = (iso: string) => {
  const q = Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1;
  const y = iso.slice(0, 4);
  return { key: `${y}-Q${q}`, label: `Q${q} ’${y.slice(2)}`, long: `Q${q} ${y}` };
};

/** Every number of the overview, computed from the data set chosen in Settings. */
export function overviewOf(S: DatasetState): Overview {
  const split = S.source;
  const items: Item[] = docsOf(split).map((rec) => {
    const v = viewOf(rec, split, S.edits[rec.id]);
    return { v, row: rowOf(v, statusOf(S, rec.id)) };
  });

  const open = items.filter((x) => x.row.status === "open");
  const isNot = (x: Item) => x.v.decision === "not_pay";

  // Reasons over every Don't-pay invoice of the set, so they do not shrink as invoices are decided.
  const byReason = new Map<ReasonKey, Item[]>();
  for (const x of items.filter(isNot)) {
    const k = reasonKey(x.v);
    byReason.set(k, [...(byReason.get(k) ?? []), x]);
  }
  const reasons: Reason[] = [...byReason.entries()]
    .map(([key, xs]) => {
      const top = xs.reduce((a, b) => (b.row.chf > a.row.chf ? b : a));
      return { key, label: reasonLabel(key, split), n: xs.length, chf: xs.reduce((s, x) => s + x.row.chf, 0), top };
    })
    .sort((a, b) => b.n - a.n || b.chf - a.chf);

  const per = new Map<string, Period>();
  let undated = 0;
  for (const x of items) {
    const d = x.v.flat.issued_on;
    if (!d || !/^\d{4}-\d{2}/.test(d)) {
      undated++;
      continue;
    }
    const q = quarterOf(d);
    const p = per.get(q.key) ?? { ...q, pay: 0, not: 0 };
    if (isNot(x)) p.not++;
    else p.pay++;
    per.set(q.key, p);
  }

  let model: ModelStats | null = null;
  if (split === "train") {
    const wrong = items.filter((x) => x.v.modelWrong);
    model = {
      wrong: wrong.length,
      wouldPay: wrong.filter((x) => x.v.rec.modelDisp === "pay").length,
      wouldBlock: wrong.filter((x) => x.v.rec.modelDisp === "not_pay").length,
      misread: items.filter((x) => x.v.diffs.length > 0).length,
    };
  }

  const openIds = new Set(open.map((x) => x.v.rec.id));

  return {
    total: items.length,
    open,
    released: items.filter((x) => x.row.status === "released"),
    blocked: items.filter((x) => x.row.status === "blocked"),
    pay: money(items.filter((x) => !isNot(x))),
    not: money(items.filter(isNot)),
    openPay: money(open.filter((x) => !isNot(x))),
    openNot: money(open.filter(isNot)),
    reasons,
    largestNot: open.filter(isNot).sort((a, b) => b.row.chf - a.row.chf),
    periods: [...per.values()].sort((a, b) => (a.key < b.key ? -1 : 1)),
    undated,
    model,
    nextId: reviewOrder(split).find((id) => openIds.has(id)) ?? null,
  };
}
