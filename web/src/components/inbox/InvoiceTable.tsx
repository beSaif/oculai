"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { ISSUE_NONE, ISSUE_REVIEW, ISSUE_TEXT } from "@/data/inbox";
import { DECISION_STYLE } from "@/lib/constants";
import { dmy, dueText, fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import type { Invoice } from "@/lib/types";
import { ArrowDown, Ban, Check, Warning } from "./icons";

export type InboxRow = Invoice & { dueDays: number; chf: number };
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
      <table aria-busy={loading} className="w-full min-w-[960px] table-fixed border-collapse text-sm leading-5">
        <colgroup>
          <col className="w-[28%]" />
          <col className="w-[15%]" />
          <col className="w-[17%]" />
          <col className="w-[24%]" />
          <col className="w-[16%]" />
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

function Row({ x, selected }: { x: InboxRow; selected: boolean }) {
  const fi = x.failed;
  const overdue = x.dueDays < 0 && x.status !== "released";
  const issue = fi ? ISSUE_TEXT[fi] : x.decision === "review" ? ISSUE_REVIEW : ISSUE_NONE;
  const issueCls =
    fi && x.status !== "overridden"
      ? "font-medium text-stop"
      : x.decision === "review"
        ? "font-medium text-review"
        : "text-muted";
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
      <td className="num px-3 pr-8 text-right font-medium whitespace-nowrap text-ink">
        <span className="font-normal text-muted">{x.cur}</span> {fmt(x.total)}
      </td>
      <td className="px-3">
        <span className={`text-[13px] leading-[18px] ${issueCls}`}>{issue}</span>
      </td>
      <td className="px-3 whitespace-nowrap">
        <span
          className="inline-flex h-6 items-center gap-[5px] rounded-lg border pr-2.5 pl-2 text-[13px] font-medium"
          style={{ color, background: bg, borderColor: border }}
        >
          {x.decision === "pay" && <Check size={14} width={2} />}
          {x.decision === "review" && <Warning size={14} width={2} />}
          {x.decision === "not_pay" && <Ban size={14} width={2} />}
          {label}
        </span>
      </td>
    </tr>
  );
}
