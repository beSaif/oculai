"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import { DECISION_STYLE } from "@/lib/constants";
import type { DocRow } from "@/lib/dataset";
import { dmy, fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import { DivergingRiskBar, RiskBreakdownPopover, riskColor } from "@/components/risk/RiskVisuals";
import { ArrowDown, Ban, Check } from "./icons";

/** A train or test invoice as a row: `ds` has its issue text, dates and, on train, the model's wrong call. */
export type InboxRow = DocRow;
export type SortKey = "risk" | "due" | "amount";
export type Sort = { key: SortKey; dir: "asc" | "desc" } | null;

const TH = "border-b border-[rgba(23,23,23,0.10)] text-[13px] font-medium text-muted";
const SKELETON = [160, 120, 190, 140, 170, 110, 150, 130].map((w, i) => ({ w1: w, w2: 60 + ((i * 13) % 40) }));

type Props = {
  rows: InboxRow[];
  loading: boolean;
  sort: Sort;
  onSort: (k: SortKey) => void;
  selected: Record<string, boolean>;
  /** Cluster the rows under one header per vendor. */
  grouped?: boolean;
};

/** The invoice table of the inbox (Queue.dc.html), with sortable Due and Amount. */
export function InvoiceTable({ rows, loading, sort, onSort, selected, grouped = false }: Props) {
  const body = useRef<HTMLTableSectionElement>(null);
  const [hoverRisk, setHoverRisk] = useState<{ row: InboxRow; top: number; left: number; placeAbove: boolean } | null>(null);

  const showHoverRisk = (row: InboxRow, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const popW = 290;
    const left = Math.max(12, Math.min(window.innerWidth - popW - 12, r.right - popW));
    const placeAbove = r.top > 210;
    const top = placeAbove ? r.top - 8 : r.bottom + 8;
    setHoverRisk({ row, top, left, placeAbove });
  };

  // J / K move between rows, Enter opens the focused one (the row link).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k !== "j" && k !== "k") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const links = Array.from(body.current?.querySelectorAll<HTMLAnchorElement>("a[data-row]") ?? []);
      if (!links.length) return;
      e.preventDefault();
      const i = links.indexOf(document.activeElement as HTMLAnchorElement);
      const next = i === -1 ? 0 : Math.min(links.length - 1, Math.max(0, i + (k === "j" ? 1 : -1)));
      links[next].focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const sortAria = (k: SortKey) => {
    if (k === "risk" && !sort && !grouped) return "descending";
    return sort?.key === k ? (sort.dir === "asc" ? "ascending" : "descending") : "none";
  };
  const arrowStyle = (k: SortKey): React.CSSProperties => {
    const active = sort?.key === k || (k === "risk" && !sort && !grouped);
    const desc = sort?.key === k ? sort.dir === "desc" : k === "risk";
    const up = k === "due" ? desc : !desc;
    return {
      opacity: active ? 1 : 0.4,
      transform: `rotate(${up ? "180deg" : "0deg"})`,
      transition: "transform 150ms cubic-bezier(0.22,1,0.36,1)",
    };
  };
  const headBtn = (k: SortKey) => {
    const active = sort?.key === k || (k === "risk" && !sort && !grouped);
    return `inline-flex h-8 items-center gap-1 border-0 bg-transparent px-1 text-[13px] font-medium ${active ? "text-ink" : "text-muted"}`;
  };

  const overdueRows = rows.filter((x) => x.risks.overdue);
  const byRiskRows = rows.filter((x) => !x.risks.overdue);
  const showRiskBands = !loading && !grouped && !sort && rows.length > 0;

  return (
    <div className="relative overflow-x-auto border-t border-[rgba(23,23,23,0.10)]">
      <table aria-busy={loading} className="w-full min-w-[660px] table-fixed border-collapse text-sm leading-5">
        <colgroup>
          <col className="w-[23%]" />
          <col className="w-[13%]" />
          <col className="w-[15%]" />
          <col className="w-[21%]" />
          <col className="w-[14%]" />
          <col className="w-[14%]" />
        </colgroup>
        <caption className="absolute size-px overflow-hidden [clip:rect(0_0_0_0)]">Invoices in the selected view</caption>
        <thead>
          <tr className="bg-page text-left">
            <th scope="col" className={`${TH} pr-3 pl-4`}>
              {grouped ? "Invoice" : "Vendor"}
            </th>
            <th scope="col" aria-sort={sortAria("due")} className={`${TH} px-3`}>
              <button type="button" onClick={() => onSort("due")} className={headBtn("due")}>
                Due date
                <ArrowDown size={14} style={arrowStyle("due")} className="motion-reduce:transition-none" />
              </button>
            </th>
            <th scope="col" aria-sort={sortAria("amount")} className={`${TH} px-3 pr-6 text-right`}>
              <button type="button" onClick={() => onSort("amount")} className={headBtn("amount")}>
                Amount
                <ArrowDown size={14} style={arrowStyle("amount")} />
              </button>
            </th>
            <th scope="col" className={`${TH} px-3`}>
              Issue
            </th>
            <th scope="col" className={`${TH} px-3`}>
              Decision
            </th>
            <th scope="col" aria-sort={sortAria("risk")} className={`${TH} px-3 pr-4 text-right`}>
              <button type="button" onClick={() => onSort("risk")} className={headBtn("risk")}>
                Risk
                <ArrowDown size={14} style={arrowStyle("risk")} className="motion-reduce:transition-none" />
              </button>
            </th>
          </tr>
        </thead>
        <tbody ref={body}>
          {loading &&
            SKELETON.map((s, i) => (
              <tr key={i} className="h-[52px] border-b border-[rgba(23,23,23,0.06)]">
                <td className="px-3">
                  <span className="sk block h-3 bg-hover" style={{ width: s.w1 }} />
                  <span className="sk mt-1.5 block h-2.5 w-[88px] bg-hover" />
                </td>
                <td className="px-3">
                  <span className="sk block h-3 w-16 bg-hover" />
                </td>
                <td className="px-3">
                  <span className="sk ml-auto block h-3 bg-hover" style={{ width: s.w2 }} />
                </td>
                <td className="px-3">
                  <span className="sk block h-2 w-[76px] bg-hover" />
                </td>
                <td className="px-3">
                  <span className="sk block h-[22px] w-[84px] rounded-lg bg-hover" />
                </td>
                <td className="px-3 pr-4">
                  <span className="sk ml-auto block h-3 w-20 bg-hover" />
                </td>
              </tr>
            ))}
          {showRiskBands && (
            <>
              {overdueRows.length > 0 && (
                <>
                  <tr className="h-8 border-b border-[#fecaca]/80 bg-[#fef2f2]/90">
                    <th scope="colgroup" colSpan={6} className="px-4 text-left text-[12px] font-medium text-[#b42318]">
                      <span>Overdue · {overdueRows.length}</span>
                      <span className="ml-2 font-normal text-[#b42318]/80">· pinned, most days late first</span>
                    </th>
                  </tr>
                  {overdueRows.map((x) => (
                    <Row
                      key={x.id}
                      x={x}
                      selected={!!selected[x.id]}
                      grouped={false}
                      onHoverRisk={showHoverRisk}
                      onLeaveRisk={() => setHoverRisk(null)}
                    />
                  ))}
                </>
              )}
              {byRiskRows.length > 0 && (
                <>
                  <tr className="h-8 border-b border-[rgba(23,23,23,0.10)] bg-page">
                    <th scope="colgroup" colSpan={6} className="px-4 text-left text-[12px] font-medium text-ink">
                      <span>By risk · {byRiskRows.length}</span>
                      <span className="ml-2 font-normal text-muted">· highest first, ties by earlier due date</span>
                    </th>
                  </tr>
                  {byRiskRows.map((x) => (
                    <Row
                      key={x.id}
                      x={x}
                      selected={!!selected[x.id]}
                      grouped={false}
                      onHoverRisk={showHoverRisk}
                      onLeaveRisk={() => setHoverRisk(null)}
                    />
                  ))}
                </>
              )}
            </>
          )}
          {!loading &&
            !grouped &&
            !showRiskBands &&
            rows.map((x) => (
              <Row
                key={x.id}
                x={x}
                selected={!!selected[x.id]}
                grouped={false}
                onHoverRisk={showHoverRisk}
                onLeaveRisk={() => setHoverRisk(null)}
              />
            ))}
          {!loading &&
            grouped &&
            groupByVendor(rows).map((g) => (
              <Fragment key={g.vendor}>
                <tr className="h-9 border-b border-[rgba(23,23,23,0.10)] bg-page">
                  <th scope="colgroup" colSpan={6} className="pr-4 pl-4 text-left text-[13px] font-medium text-ink">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate">
                        {g.vendor}
                        <span className="num ml-2 font-normal text-muted">
                          {g.rows.length} {g.rows.length === 1 ? "invoice" : "invoices"}
                        </span>
                      </span>
                      <span className="num whitespace-nowrap">
                        <span className="font-normal text-muted">CHF</span> {fmt(g.total)}
                      </span>
                    </div>
                  </th>
                </tr>
                {g.rows.map((x) => (
                  <Row
                    key={x.id}
                    x={x}
                    selected={!!selected[x.id]}
                    grouped
                    onHoverRisk={showHoverRisk}
                    onLeaveRisk={() => setHoverRisk(null)}
                  />
                ))}
              </Fragment>
            ))}
        </tbody>
      </table>
      {hoverRisk && (
        <div
          className="pointer-events-none fixed z-50"
          style={{
            left: hoverRisk.left,
            top: hoverRisk.top,
            transform: hoverRisk.placeAbove ? "translateY(-100%)" : undefined,
          }}
        >
          <RiskBreakdownPopover row={hoverRisk.row} />
        </div>
      )}
    </div>
  );
}

interface VendorGroup {
  vendor: string;
  rows: InboxRow[];
  /** Sum in CHF. */
  total: number;
  open: number;
}

/** One group per vendor, in the order the vendors first appear, so the current sort still decides what comes first. */
export function groupByVendor(rows: InboxRow[]): VendorGroup[] {
  const by = new Map<string, VendorGroup>();
  rows.forEach((x) => {
    // By name: on real invoices the same vendor shows up with and without a known UID.
    const key = x.vendor;
    let g = by.get(key);
    if (!g) by.set(key, (g = { vendor: x.vendor, rows: [], total: 0, open: 0 }));
    g.rows.push(x);
    g.total += x.chf;
    if (x.status === "open") g.open++;
  });
  return [...by.values()];
}

/** `grouped`: the vendor is already in the group header, so the row leads with the invoice number. */
function Row({
  x,
  selected,
  grouped,
  onHoverRisk,
  onLeaveRisk,
}: {
  x: InboxRow;
  selected: boolean;
  grouped: boolean;
  onHoverRisk: (row: InboxRow, el: HTMLElement) => void;
  onLeaveRisk: () => void;
}) {
  const ds = x.ds;
  const issueCls = x.decision === "not_pay" ? "font-medium text-stop" : "text-muted";
  const [label, color, bg, border] = DECISION_STYLE[x.decision];
  const router = useRouter();

  return (
    // The whole row opens the invoice. No stretched-link overlay: `position: relative`
    // on a <tr> is not honoured everywhere, and the overlay then covers the page (tabs included).
    <tr
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a, button")) return;
        if (e.metaKey || e.ctrlKey) window.open(routes.invoice(x.id), "_blank");
        else router.push(routes.invoice(x.id));
      }}
      className={`group h-[52px] cursor-pointer border-b border-[rgba(23,23,23,0.06)] transition-colors duration-150 ease-out-soft motion-reduce:transition-none ${
        selected ? "bg-hover" : "hover:bg-page"
      }`}
    >
      <td className="truncate py-1.5 pr-3 pl-4">
        <Link
          href={routes.invoice(x.id)}
          data-row=""
          aria-label={`Open invoice ${x.number} from ${x.vendor}`}
          className={`font-medium text-ink no-underline underline-offset-[3px] group-hover:underline ${grouped ? "mono" : ""}`}
        >
          {grouped ? x.number : x.vendor}
        </Link>
        {!grouped && <div className="mono text-xs leading-4 text-muted">{x.number}</div>}
      </td>
      <td className="px-3 py-1.5 whitespace-nowrap">
        <div className="num font-medium text-ink">{ds.due ? dmy(ds.due) : "—"}</div>
        {x.risks.overdue && (
          <div className="num text-xs leading-4 font-medium text-stop">Overdue {Math.abs(x.dueDays)}d</div>
        )}
        {x.risks.dueSoon && (
          <div className="num text-xs leading-4 font-medium text-review">
            {x.dueDays === 0 ? "Due today" : `Due in ${x.dueDays}d`}
          </div>
        )}
      </td>
      <td className="num px-3 py-1.5 pr-8 text-right font-medium whitespace-nowrap text-ink">
        {ds.noTotal ? (
          <span className="font-normal text-muted">No total</span>
        ) : (
          <>
            <div>
              <span className="font-normal text-muted">{x.cur}</span> {fmt(x.total)}
            </div>
            {x.risks.highAmount && <div className="text-[11px] leading-4 font-medium text-review">High amount</div>}
          </>
        )}
      </td>
      <td className="px-3 py-1.5">
        <span className={`text-[13px] leading-[18px] ${issueCls}`}>{ds.issue}</span>
      </td>
      <td className="px-3 whitespace-nowrap">
        <span
          className="inline-flex h-6 items-center gap-[5px] rounded-lg border pr-2.5 pl-2 text-[13px] font-medium"
          style={{ color, background: bg, borderColor: border }}
        >
          {x.decision === "pay" && <Check size={14} width={2} />}
          {x.decision === "not_pay" && <Ban size={14} width={2} />}
          {label}
        </span>
        {ds.modelSaid && (
          <span className="ml-2 text-xs font-medium text-stop">model said {DECISION_STYLE[ds.modelSaid][0]}</span>
        )}
        {x.status !== "open" && <span className="ml-2 text-xs text-muted">{x.status === "released" ? "released" : "blocked"}</span>}
      </td>
      <td
        className="px-3 pr-4 whitespace-nowrap"
        onMouseEnter={(e) => onHoverRisk(x, e.currentTarget)}
        onMouseLeave={onLeaveRisk}
      >
        <div
          tabIndex={0}
          aria-label={`Risk ${x.risks.score} ${x.risks.band}, Model ${x.risks.model}, Payment ${x.risks.payment}`}
          onFocus={(e) => onHoverRisk(x, e.currentTarget)}
          onBlur={onLeaveRisk}
          className="flex items-center justify-end gap-2 rounded py-1 outline-none focus-visible:ring-2 focus-visible:ring-ink/40"
        >
          <DivergingRiskBar model={x.risks.model} payment={x.risks.payment} compact />
          <span className={`num w-7 text-right text-[13px] font-semibold ${riskColor(x.risks.band)}`}>{x.risks.score}</span>
        </div>
      </td>
    </tr>
  );
}
