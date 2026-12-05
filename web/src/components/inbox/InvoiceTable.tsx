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
import { say, vendorName } from "@/lib/dataset";
import { useT } from "@/lib/i18n";

/** A train or test invoice as a row: `ds` has its issue text, dates and, on train, the model's wrong call. */
export type InboxRow = DocRow;
export type SortKey = "due" | "amount" | "risk";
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

/** The invoice table of the inbox (Queue.dc.html), with sortable Due, Amount and Risk. */
export function InvoiceTable({ rows, loading, sort, onSort, selected, grouped = false }: Props) {
  const t = useT();
  const body = useRef<HTMLTableSectionElement>(null);
  // The risk breakdown, fixed to the viewport so the table's horizontal scroll does not clip it.
  const [tip, setTip] = useState<{ row: InboxRow; top: number; left: number; above: boolean } | null>(null);
  const showTip = (row: InboxRow, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const above = r.top > 210;
    setTip({ row, left: Math.max(12, Math.min(window.innerWidth - 302, r.right - 290)), top: above ? r.top - 8 : r.bottom + 8, above });
  };
  const hideTip = () => setTip(null);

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

  const sortAria = (k: SortKey) => (sort?.key === k ? (sort.dir === "asc" ? "ascending" : "descending") : "none");
  const arrowStyle = (k: SortKey): React.CSSProperties => ({
    opacity: sort?.key === k ? 1 : 0.4,
    transform: `rotate(${sort?.key === k && sort.dir === "desc" ? "180deg" : "0deg"})`,
    transition: "transform 150ms cubic-bezier(0.22,1,0.36,1)",
  });
  const headBtn = (k: SortKey) =>
    `inline-flex h-8 items-center gap-1 border-0 bg-transparent px-1 text-[13px] font-medium ${sort?.key === k ? "text-ink" : "text-muted"}`;

  return (
    <div className="overflow-x-auto border-t border-[rgba(23,23,23,0.10)]">
      <table aria-busy={loading} className="w-full min-w-[1040px] table-fixed border-collapse text-sm leading-5">
        <colgroup>
          <col className="w-[25%]" />
          <col className="w-[12%]" />
          <col className="w-[15%]" />
          <col className="w-[22%]" />
          <col className="w-[15%]" />
          <col className="w-[11%]" />
        </colgroup>
        <caption className="absolute size-px overflow-hidden [clip:rect(0_0_0_0)]">{t("Invoices in the selected view")}</caption>
        <thead>
          <tr className="bg-page text-left">
            <th scope="col" className={`${TH} pr-3 pl-4`}>
              {grouped ? t("Invoice") : t("Vendor")}
            </th>
            <th scope="col" aria-sort={sortAria("due")} className={`${TH} px-3`}>
              <button type="button" onClick={() => onSort("due")} className={headBtn("due")}>
                {t("Due date")}
                <ArrowDown size={14} style={arrowStyle("due")} className="motion-reduce:transition-none" />
              </button>
            </th>
            <th scope="col" aria-sort={sortAria("amount")} className={`${TH} px-3 pr-8 text-right`}>
              <button type="button" onClick={() => onSort("amount")} className={headBtn("amount")}>
                {t("Amount")}
                <ArrowDown size={14} style={arrowStyle("amount")} />
              </button>
            </th>
            <th scope="col" className={`${TH} px-3`}>
              {t("Issue")}
            </th>
            <th scope="col" className={`${TH} px-3`}>
              {t("Decision")}
            </th>
            <th scope="col" aria-sort={sortAria("risk")} className={`${TH} px-3 pr-4 text-right`}>
              <button type="button" onClick={() => onSort("risk")} className={headBtn("risk")}>
                {t("Risk")}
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
          {!loading && !grouped && rows.map((x) => <Row key={x.id} x={x} selected={!!selected[x.id]} grouped={false} onTip={showTip} offTip={hideTip} />)}
          {!loading &&
            grouped &&
            groupByVendor(rows).map((g) => (
              <Fragment key={g.vendor}>
                <tr className="h-9 border-b border-[rgba(23,23,23,0.10)] bg-page">
                  <th scope="colgroup" colSpan={6} className="pr-4 pl-4 text-left text-[13px] font-medium text-ink">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate">
                        {vendorName(t, g.vendor)}
                        <span className="num ml-2 font-normal text-muted">
                          {g.rows.length === 1 ? t("1 invoice") : t("{n} invoices", { n: g.rows.length })}
                        </span>
                      </span>
                      <span className="num whitespace-nowrap">
                        <span className="font-normal text-muted">CHF</span> {fmt(g.total)}
                      </span>
                    </div>
                  </th>
                </tr>
                {g.rows.map((x) => (
                  <Row key={x.id} x={x} selected={!!selected[x.id]} grouped onTip={showTip} offTip={hideTip} />
                ))}
              </Fragment>
            ))}
        </tbody>
      </table>
      {tip && (
        <div className="pointer-events-none fixed z-50" style={{ left: tip.left, top: tip.top, transform: tip.above ? "translateY(-100%)" : undefined }}>
          <RiskBreakdownPopover row={tip.row} />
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
  onTip,
  offTip,
}: {
  x: InboxRow;
  selected: boolean;
  grouped: boolean;
  onTip: (row: InboxRow, el: HTMLElement) => void;
  offTip: () => void;
}) {
  const ds = x.ds;
  const issueCls = x.decision === "not_pay" ? "font-medium text-stop" : "text-muted";
  const [label, color, bg, border] = DECISION_STYLE[x.decision];
  const router = useRouter();
  const t = useT();
  const vendor = vendorName(t, x.vendor);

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
          aria-label={t("Open invoice {number} from {vendor}", { number: x.number, vendor })}
          className={`font-medium text-ink no-underline underline-offset-[3px] group-hover:underline ${grouped ? "mono" : ""}`}
        >
          {grouped ? x.number : vendor}
        </Link>
        {!grouped && (
          <div className="text-xs leading-4 text-muted">
            <span className="mono">{x.number}</span>
            {x.uploaded && <span className="ml-1.5 rounded bg-hover px-1.5 py-px text-[11px] font-medium text-body">{t("Uploaded")}</span>}
          </div>
        )}
        {grouped && x.uploaded && <span className="ml-1.5 rounded bg-hover px-1.5 py-px text-[11px] font-medium text-body">{t("Uploaded")}</span>}
      </td>
      <td className="px-3 py-1.5 whitespace-nowrap">
        <div className="num font-medium text-ink">{ds.due ? dmy(ds.due) : "—"}</div>
      </td>
      <td className="num px-3 pr-8 text-right font-medium whitespace-nowrap text-ink">
        {ds.noTotal ? (
          <span className="font-normal text-muted">{t("No total")}</span>
        ) : (
          <>
            <span className="font-normal text-muted">{x.cur}</span> {fmt(x.total)}
          </>
        )}
      </td>
      <td className="px-3">
        <span className={`text-[13px] leading-[18px] ${issueCls}`}>{say(ds.issueMsg, t)}</span>
      </td>
      <td className="px-3 whitespace-nowrap">
        <span
          className="inline-flex h-6 items-center gap-[5px] rounded-lg border pr-2.5 pl-2 text-[13px] font-medium"
          style={{ color, background: bg, borderColor: border }}
        >
          {x.decision === "pay" && <Check size={14} width={2} />}
          {x.decision === "not_pay" && <Ban size={14} width={2} />}
          {t(label)}
        </span>
        {ds.modelSaid && (
          <span className="ml-2 text-xs font-medium text-stop">{t("model said {decision}", { decision: t(DECISION_STYLE[ds.modelSaid][0]) })}</span>
        )}
        {x.status !== "open" && <span className="ml-2 text-xs text-muted">{x.status === "released" ? t("released") : t("blocked")}</span>}
      </td>
      <td className="px-3 pr-4 whitespace-nowrap" onMouseEnter={(e) => onTip(x, e.currentTarget)} onMouseLeave={offTip}>
        <div
          tabIndex={0}
          aria-label={t("Risk {score}, {band}: model uncertainty {model}, payment exposure {payment}", {
            score: x.risks.score,
            band: t(x.risks.band),
            model: x.risks.model,
            payment: x.risks.payment,
          })}
          onFocus={(e) => onTip(x, e.currentTarget)}
          onBlur={offTip}
          className="flex items-center justify-end gap-2 rounded py-1 outline-none focus-visible:ring-2 focus-visible:ring-ink/40"
        >
          <DivergingRiskBar model={x.risks.model} payment={x.risks.payment} compact />
          <span className={`num w-7 text-right text-[13px] font-semibold ${riskColor(x.risks.band)}`}>{x.risks.score}</span>
        </div>
      </td>
    </tr>
  );
}
