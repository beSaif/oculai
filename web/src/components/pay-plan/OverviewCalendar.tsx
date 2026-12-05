"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DivergingRiskBar, riskColor, riskPillClasses } from "@/components/risk/RiskVisuals";
import { QUEUE_AS_OF } from "@/lib/constants";
import { sourceLabel, type DocRow } from "@/lib/dataset";
import { useDataset, useRows } from "@/lib/dataset-store";
import { fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import "./pay-plan.css";

type CalFilter = "all" | "pay" | "not_pay" | "high";

const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const LEGAL_SUFFIX = /\b(AG|SA|GmbH|Sàrl|Sagl|S\.à r\.l\.|S\.p\.A\.|S\.A\.|Ltd)\b/gi;

function shortName(name: string): string {
  const cleaned = name.replace(LEGAL_SUFFIX, "").replace(/\s+/g, " ").trim();
  return cleaned || name;
}

function monthRange(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const last = new Date(Date.UTC(y, m, 0));
  const startDow = (first.getUTCDay() + 6) % 7; // 0 = Mon
  const start = new Date(Date.UTC(y, m - 1, 1 - startDow));
  const endDow = (last.getUTCDay() + 6) % 7;
  const end = new Date(Date.UTC(y, m - 1, last.getUTCDate() + (6 - endDow)));
  const totalDays = Math.round((+end - +start) / 86400000) + 1;
  const rows = Math.round(totalDays / 7);
  return { y, m, start, rows };
}

function isoUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(d: Date, n: number): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n));
}

function compactMoney(cur: string, n: number): string {
  if (n >= 100000) return `${cur} ${Math.round(n / 1000)}k`;
  return `${cur} ${Math.round(n).toLocaleString("de-CH")}`;
}

/** Overview: every invoice deadline on one navigable calendar, powered by the live dataset & Risk Score. */
export function OverviewScreen() {
  const S = useDataset();
  const rows = useRows();
  const srcLabel = sourceLabel(S.source);

  const [month, setMonth] = useState<string>(QUEUE_AS_OF.slice(0, 7));
  const [filter, setFilter] = useState<CalFilter>("all");
  const [popId, setPopId] = useState<string | null>(null);
  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});

  // All distinct YYYY-MM months containing due dates, sorted chronologically.
  const months = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      if (!r.ds.due) continue;
      const ym = r.ds.due.slice(0, 7);
      counts.set(ym, (counts.get(ym) ?? 0) + 1);
    }
    if (!counts.has(QUEUE_AS_OF.slice(0, 7))) counts.set(QUEUE_AS_OF.slice(0, 7), 0);
    return [...counts.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([ym, count]) => ({ ym, count }));
  }, [rows]);

  const activeMonth = months.some((x) => x.ym === month) ? month : (months[months.length - 1]?.ym ?? QUEUE_AS_OF.slice(0, 7));
  const monthIdx = months.findIndex((x) => x.ym === activeMonth);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filter === "pay") return r.decision === "pay";
      if (filter === "not_pay") return r.decision === "not_pay";
      if (filter === "high") return r.risks.score >= 70;
      return true;
    });
  }, [rows, filter]);

  const byDay = useMemo(() => {
    const map = new Map<string, DocRow[]>();
    for (const r of filtered) {
      if (!r.ds.due) continue;
      const list = map.get(r.ds.due) ?? [];
      list.push(r);
      map.set(r.ds.due, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => b.risks.score - a.risks.score || b.chf - a.chf);
    }
    return map;
  }, [filtered]);

  // Close chip popover on outside click or Escape.
  useEffect(() => {
    if (!popId) return;
    const down = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest(".pp-pop, [data-chip]")) setPopId(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPopId(null);
    };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [popId]);

  const { y, m, start, rows: calRows } = monthRange(activeMonth);
  const monthLabel = `${MONTH_FULL[m - 1]} ${y}`;

  // Stats for active month
  const monthRows = filtered.filter((r) => r.ds.due?.startsWith(activeMonth));
  const monthPay = monthRows.filter((r) => r.decision === "pay");
  const monthBlocked = monthRows.filter((r) => r.decision === "not_pay");
  const monthPayChf = monthPay.reduce((s, r) => s + r.chf, 0);
  const monthBlockedChf = monthBlocked.reduce((s, r) => s + r.chf, 0);
  const overdueAll = rows.filter((r) => r.risks.overdue).length;

  const cells: React.ReactNode[] = [];
  for (let r = 0; r < calRows; r++) {
    let wkPayChf = 0;
    let wkBlkChf = 0;
    let wkCount = 0;

    for (let c = 0; c < 7; c++) {
      const d = addDays(start, r * 7 + c);
      const k = isoUtc(d);
      const dayItems = byDay.get(k) ?? [];
      for (const item of dayItems) {
        wkCount += 1;
        if (item.decision === "pay") wkPayChf += item.chf;
        else wkBlkChf += item.chf;
      }

      const isOut = d.getUTCMonth() !== m - 1;
      const isOff = c >= 5;
      const isToday = k === QUEUE_AS_OF;
      const cls = ["pp-day", isOut ? "is-out" : "", isOff ? "is-off" : "", isToday ? "is-today" : ""].filter(Boolean).join(" ");

      const showAll = !!expandedDays[k];
      const visible = showAll ? dayItems : dayItems.slice(0, 3);
      const openItem = dayItems.find((x) => x.id === popId);

      cells.push(
        <div key={k} className={cls}>
          <div className="pp-day-h">
            <span className="pp-day-n">
              {d.getUTCDate()}
              {d.getUTCDate() === 1 ? ` ${MO[d.getUTCMonth()]}` : ""}
            </span>
            {isToday ? (
              <span className="pp-tag">Ref date</span>
            ) : dayItems.length > 0 ? (
              <span className="num text-[10px] text-muted">{dayItems.length} due</span>
            ) : null}
          </div>

          {visible.map((x) => {
            const isPay = x.decision === "pay";
            return (
              <button
                key={x.id}
                type="button"
                data-chip={x.id}
                onClick={() => setPopId(popId === x.id ? null : x.id)}
                title={`${x.vendor} · ${x.cur} ${fmt(x.total)} · Risk ${x.risks.score} (${x.risks.band})`}
                className={`pp-chip !cursor-pointer ${isPay ? "is-s" : "!border-[#f5c2c0] !bg-[#fef2f2] !text-[#b42318]"} ${popId === x.id ? "is-on" : ""}`}
              >
                <span className="flex w-full items-baseline justify-between gap-1">
                  <span className="pp-chip-v">{shortName(x.vendor)}</span>
                  <span
                    className={`num flex-none text-[10px] font-semibold ${
                      isPay ? (x.risks.score >= 70 ? "text-[#fca5a5]" : "text-white/80") : riskColor(x.risks.band)
                    }`}
                  >
                    R{x.risks.score}
                  </span>
                </span>
                <span className="pp-chip-a num">{x.ds.noTotal ? "No total" : compactMoney(x.cur, x.total)}</span>
              </button>
            );
          })}

          {dayItems.length > 3 && (
            <button
              type="button"
              onClick={() => setExpandedDays((prev) => ({ ...prev, [k]: !prev[k] }))}
              className="mt-0.5 rounded border border-line bg-page px-1.5 py-0.5 text-left text-[11px] font-medium text-muted hover:text-ink"
            >
              {showAll ? "Show fewer" : `+${dayItems.length - 3} more deadlines`}
            </button>
          )}

          {openItem && (
            <div
              className={`pp-pop ${c >= 4 ? "pp-pop-r" : ""} ${r >= calRows - 2 ? "!top-auto !bottom-[calc(100%-6px)]" : ""}`}
              role="dialog"
              aria-label={`${openItem.vendor} deadline`}
            >
              <div className="pp-pop-h">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-ink">{openItem.vendor}</div>
                  <div className="mono text-[11px] text-muted">{openItem.number}</div>
                </div>
                <button type="button" className="pp-x" onClick={() => setPopId(null)} aria-label="Close">
                  ×
                </button>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <span className="pp-pop-amt num">
                  {openItem.cur} {fmt(openItem.total)}
                </span>
                <span className={`num rounded-full border px-2 py-0.5 text-[11px] font-semibold ${riskPillClasses(openItem.risks.band)}`}>
                  {openItem.risks.score} {openItem.risks.band} risk
                </span>
              </div>

              <div className="rounded-lg border border-line bg-page/60 p-2">
                <DivergingRiskBar model={openItem.risks.model} payment={openItem.risks.payment} />
                <div className="num mt-1 flex justify-between text-[11px] text-muted">
                  <span className="text-[#6d28d9]">
                    Model {openItem.risks.model} (OCR {openItem.risks.mOcr} · LLM {openItem.risks.mLlm})
                  </span>
                  <span className="text-[#0369a1]">Payment {openItem.risks.payment}</span>
                </div>
              </div>

              <div className={`pp-pop-st ${openItem.decision === "pay" ? "is-s" : "!bg-[#fef2f2] !text-[#b42318]"}`}>
                {openItem.decision === "pay" ? "Pay · checks cleared" : `Don't pay · ${openItem.ds.issue}`}
              </div>

              <p className="pp-pop-fit">{openItem.risks.dueNote}</p>

              <div className="pp-pop-a">
                <Link href={routes.invoice(openItem.id)} className="pp-btn pp-btn-p no-underline">
                  Open invoice →
                </Link>
              </div>
            </div>
          )}
        </div>,
      );
    }

    const wkTotal = wkPayChf + wkBlkChf;
    const payPct = wkTotal > 0 ? Math.round((wkPayChf / wkTotal) * 100) : 0;
    cells.push(
      <div key={`w${r}`} className="pp-cal-w">
        <span className="pp-sub">{wkCount ? `${wkCount} deadline${wkCount === 1 ? "" : "s"}` : "No deadlines"}</span>
        <span className="num text-[13px]">{wkTotal > 0 ? `CHF ${Math.round(wkTotal).toLocaleString("de-CH")}` : "—"}</span>
        {wkTotal > 0 && (
          <>
            <span className="pp-bar" title={`Pay ${payPct}% · Don't pay ${100 - payPct}%`}>
              <i className="pp-seg pp-seg-s" style={{ width: `${payPct}%` }} />
              {wkBlkChf > 0 && <i className="pp-seg" style={{ width: `${100 - payPct}%` }} />}
            </span>
            <span className="pp-sub num text-[11px]">
              {wkPayChf > 0 ? `Pay ${Math.round(wkPayChf / 1000)}k` : "Pay 0"}
              {wkBlkChf > 0 ? ` · Blk ${Math.round(wkBlkChf / 1000)}k` : ""}
            </span>
          </>
        )}
      </div>,
    );
  }

  const refYm = QUEUE_AS_OF.slice(0, 7);

  return (
    <main className="pp mx-auto box-border max-w-[1520px] px-8 pt-6 pb-24 max-[720px]:p-4 max-[720px]:pb-24">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">Overview</h1>
          <p className="m-0 mt-1 text-sm text-muted">
            {srcLabel} · {rows.length} invoice deadlines across {months.length} months ({overdueAll} overdue relative to 15.05.2026). Click any deadline to inspect risk or open the invoice.
          </p>
        </div>
        <Link href={routes.inbox} className="pp-btn pp-btn-s no-underline">
          Open Invoices →
        </Link>
      </div>

      {/* Compact month & status KPI bar */}
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="pp-card px-4 py-3">
          <div className="text-[11px] font-medium tracking-wide text-muted uppercase">{monthLabel} deadlines</div>
          <div className="num mt-1 text-xl font-medium text-ink">{monthRows.length} bills</div>
          <div className="num mt-0.5 text-xs text-muted">
            CHF {fmt(monthPayChf + monthBlockedChf)} total
          </div>
        </div>
        <div className="pp-card px-4 py-3">
          <div className="text-[11px] font-medium tracking-wide text-[#166534] uppercase">Approved (Pay)</div>
          <div className="num mt-1 text-xl font-medium text-[#166534]">{monthPay.length} bills</div>
          <div className="num mt-0.5 text-xs text-muted">CHF {fmt(monthPayChf)} in {MO[m - 1]}</div>
        </div>
        <div className="pp-card px-4 py-3">
          <div className="text-[11px] font-medium tracking-wide text-[#b42318] uppercase">Blocked (Don’t pay)</div>
          <div className="num mt-1 text-xl font-medium text-[#b42318]">{monthBlocked.length} bills</div>
          <div className="num mt-0.5 text-xs text-muted">CHF {fmt(monthBlockedChf)} stopped</div>
        </div>
        <div className="pp-card px-4 py-3">
          <div className="text-[11px] font-medium tracking-wide text-muted uppercase">Queue overdue</div>
          <div className="num mt-1 text-xl font-medium text-[#b42318]">{overdueAll} bills</div>
          <div className="mt-0.5 text-xs text-muted">Before reference date 15.05.2026</div>
        </div>
      </div>

      <section aria-labelledby="ov-cal-h" className="pp-card pp-cal">
        <div className="pp-head">
          <div>
            <h2 id="ov-cal-h" className="pp-h">
              {monthLabel}
              <span className="num text-[13px] font-normal text-muted">{monthRows.length} due</span>
            </h2>
            <p className="pp-p">Real invoice due dates from your active split. Dark chips pass checks (Pay); red chips fail a check (Don’t pay).</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-line-strong bg-white p-0.5">
              <button
                type="button"
                aria-label="Previous month with deadlines"
                disabled={monthIdx <= 0}
                onClick={() => monthIdx > 0 && setMonth(months[monthIdx - 1].ym)}
                className="h-7 rounded-md border-0 bg-transparent px-2 text-sm text-body hover:bg-hover disabled:opacity-35"
              >
                ‹
              </button>
              <select
                aria-label="Select month"
                value={activeMonth}
                onChange={(e) => {
                  setMonth(e.target.value);
                  setPopId(null);
                }}
                className="num h-7 border-0 bg-transparent px-1 text-[13px] font-medium text-ink outline-none"
              >
                {months.map((entry) => {
                  const [yy, mm] = entry.ym.split("-").map(Number);
                  return (
                    <option key={entry.ym} value={entry.ym}>
                      {MO[mm - 1]} {yy} ({entry.count})
                    </option>
                  );
                })}
              </select>
              <button
                type="button"
                aria-label="Next month with deadlines"
                disabled={monthIdx < 0 || monthIdx >= months.length - 1}
                onClick={() => monthIdx >= 0 && monthIdx < months.length - 1 && setMonth(months[monthIdx + 1].ym)}
                className="h-7 rounded-md border-0 bg-transparent px-2 text-sm text-body hover:bg-hover disabled:opacity-35"
              >
                ›
              </button>
            </div>

            {activeMonth !== refYm && (
              <button
                type="button"
                onClick={() => {
                  setMonth(refYm);
                  setPopId(null);
                }}
                className="pp-btn pp-btn-s"
              >
                Jump to May 2026
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter deadlines">
            {(
              [
                ["all", "All due"],
                ["pay", "Pay only"],
                ["not_pay", "Blocked only"],
                ["high", "High risk 70+"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={filter === k}
                onClick={() => {
                  setFilter(k);
                  setPopId(null);
                }}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                  filter === k ? "border-ink bg-ink text-white" : "border-[#d4d4d4] bg-white text-body hover:bg-hover"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="pp-cal-tools">
            <span className="pp-legend-i">
              <i className="pp-chip-k is-s" />
              Pay
            </span>
            <span className="pp-legend-i">
              <i className="pp-chip-k !border-[#f5c2c0] !bg-[#fef2f2]" />
              Blocked
            </span>
            <span className="pp-legend-i">
              <span className="num text-[11px] font-medium text-ink">R##</span>
              Risk Score
            </span>
          </div>
        </div>

        <div className="pp-cal-wrap">
          <div className="pp-cal-g" role="grid" aria-label={monthLabel}>
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "Week total"].map((w) => (
              <div key={w} className="pp-cal-hd" role="columnheader">
                {w}
              </div>
            ))}
            {cells}
          </div>
        </div>
      </section>
    </main>
  );
}
