"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { OUTCOME, riskBand, riskInk, type Eval } from "@/components/invoice/engine";
import { dmy, dueText, fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import type { Invoice } from "@/lib/types";
import { ArrowDown, Ban, Check } from "./icons";

export type InboxRow = Invoice & { dueDays: number; chf: number; ev: Eval };
export type SortKey = "due" | "amount";
export type Sort = { key: SortKey; dir: "asc" | "desc" } | null;

const TH = "border-b border-[rgba(23,23,23,0.10)] text-[13px] font-medium text-muted";
const SKELETON = [160, 120, 190, 140, 170, 110, 150, 130].map((w, i) => ({ w1: w, w2: 60 + ((i * 13) % 40) }));

type Props = {
  rows: InboxRow[];
  loading: boolean;
  sort: Sort;
  onSort: (k: SortKey) => void;
  selected: Record<string, boolean>;
};

/** The invoice table of the inbox (Queue.dc.html), with sortable Due and Amount. */
export function InvoiceTable({ rows, loading, sort, onSort, selected }: Props) {
  const body = useRef<HTMLTableSectionElement>(null);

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
      <table aria-busy={loading} className="w-full min-w-[1080px] table-fixed border-collapse text-sm leading-5">
        <colgroup>
          <col className="w-[24%]" />
          <col className="w-[12%]" />
          <col className="w-[15%]" />
          <col className="w-[21%]" />
          <col className="w-[13%]" />
          <col className="w-[15%]" />
        </colgroup>
        <caption className="absolute size-px overflow-hidden [clip:rect(0_0_0_0)]">Invoices in the selected view</caption>
        <thead>
          <tr className="bg-page text-left">
            <th scope="col" className={`${TH} pr-3 pl-4`}>
              Vendor
            </th>
            <th scope="col" aria-sort={sortAria("due")} className={`${TH} px-3`}>
              <button type="button" onClick={() => onSort("due")} className={headBtn("due")}>
                Due date
                <ArrowDown size={14} style={arrowStyle("due")} className="motion-reduce:transition-none" />
              </button>
            </th>
            <th scope="col" aria-sort={sortAria("amount")} className={`${TH} px-3 pr-8 text-right`}>
              <button type="button" onClick={() => onSort("amount")} className={headBtn("amount")}>
                Amount
                <ArrowDown size={14} style={arrowStyle("amount")} />
              </button>
            </th>
            <th scope="col" className={`${TH} px-3`}>
              Issue
            </th>
            <th scope="col" className={`${TH} px-3`}>
              <span
                className="inline-flex h-8 cursor-help items-center gap-1 px-1"
                title="R1 model risk · R2 OCR risk · R3 loss (money at stake). Score = decision confidence, 0–100."
              >
                Risk <span className="font-mono text-[11px] font-normal text-subtle">R1 R2 R3</span>
              </span>
            </th>
            <th scope="col" className={`${TH} px-3`}>
              Decision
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
                  <span className="sk block h-3 w-[96px] bg-hover" />
                  <span className="sk mt-1.5 block h-2.5 w-[56px] bg-hover" />
                </td>
                <td className="px-3">
                  <span className="sk block h-[22px] w-[84px] rounded-lg bg-hover" />
                </td>
              </tr>
            ))}
          {!loading && rows.map((x) => <Row key={x.id} x={x} selected={!!selected[x.id]} />)}
        </tbody>
      </table>
    </div>
  );
}

function RiskCell({ ev }: { ev: Eval }) {
  const r = ev.risk;
  const band = riskBand(r.score);
  const cells: [string, string, number][] = [
    ["R1", "Model risk", r.model],
    ["R2", "OCR risk", r.ocr],
    ["R3", "Loss", r.loss],
  ];
  return (
    <div
      aria-label={`Risk: model ${r.model}, OCR ${r.ocr}, loss ${r.loss}. Score ${r.score} of 100, ${band.label.toLowerCase()} confidence.`}
      title={`R1 model ${r.model} · R2 OCR ${r.ocr}${r.weakest ? ` (${r.weakest.label} ${r.weakest.c.toFixed(2)})` : ""} · R3 loss ${r.loss}`}
    >
      <div className="flex gap-2.5 font-mono text-[11px] leading-4">
        {cells.map(([code, , v]) => (
          <span key={code} className="inline-flex items-baseline gap-[3px]">
            <span className="text-subtle">{code}</span>
            <span className="num font-semibold" style={{ color: riskInk(v) }}>
              {v}
            </span>
          </span>
        ))}
      </div>
      <div className="mt-0.5 flex items-center gap-1.5 text-[12px] leading-4">
        <span className="relative h-1 w-12 overflow-hidden rounded-full bg-hover">
          <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${r.score}%`, background: band.ink }} />
        </span>
        <span className="num font-medium" style={{ color: band.ink }}>
          {r.score}
        </span>
      </div>
    </div>
  );
}

function Row({ x, selected }: { x: InboxRow; selected: boolean }) {
  const o = x.ev.outcome;
  const overdue = x.dueDays < 0 && x.status !== "released" && o !== "credit";
  const issue = x.ev.short;
  const issueCls =
    o === "not_pay" && x.status !== "overridden"
      ? x.ev.ibanFix || (!x.failed && x.ev.low.length)
        ? "font-medium text-review"
        : "font-medium text-stop"
      : o === "fixed"
        ? "font-medium text-[#1d4ed8]"
        : o === "credit"
          ? "text-[#6b21a8]"
          : "text-muted";
  const { word: label, ink: color, bg, border } = OUTCOME[o];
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
          className="font-medium text-ink no-underline underline-offset-[3px] group-hover:underline"
        >
          {x.vendor}
        </Link>
        <div className="mono text-xs leading-4 text-muted">{x.number}</div>
      </td>
      <td className="px-3 py-1.5 whitespace-nowrap">
        <div className={`num font-medium ${overdue ? "text-stop" : "text-ink"}`}>{dmy(x.due)}</div>
        <div className={`text-xs leading-4 ${overdue ? "text-stop" : "text-muted"}`}>{dueText(x.due)}</div>
      </td>
      <td className={`num px-3 pr-8 text-right font-medium whitespace-nowrap ${x.ev.total < 0 ? "text-[#6b21a8]" : "text-ink"}`}>
        <span className="font-normal text-muted">{x.cur}</span> {fmt(x.ev.total)}
      </td>
      <td className="px-3">
        <span className={`text-[13px] leading-[18px] ${issueCls}`}>{issue}</span>
      </td>
      <td className="px-3 py-1.5">
        <RiskCell ev={x.ev} />
      </td>
      <td className="px-3 whitespace-nowrap">
        <span
          className="inline-flex h-6 items-center gap-[5px] rounded-lg border pr-2.5 pl-2 text-[13px] font-medium"
          style={{ color, background: bg, borderColor: border }}
        >
          {(o === "pay" || o === "fixed") && <Check size={14} width={2} />}
          {o === "not_pay" && <Ban size={14} width={2} />}
          {label}
        </span>
      </td>
    </tr>
  );
}
