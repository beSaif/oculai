"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { sourceLabel, type DocRow } from "@/lib/dataset";
import { useDataset, useRows } from "@/lib/dataset-store";
import { routes } from "@/lib/routes";
import "./pay-plan.css";
import { D, MO, TODAY, add, daysBetween, iso, isBiz, money, shortName } from "./model";

/** Overview: every invoice of the data set shown in the Inbox, on its due date. */
export function OverviewScreen() {
  return (
    <main className="pp mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 max-[720px]:px-4">
      <h1 className="m-0 mb-5 text-[28px] leading-9 font-medium text-ink">Overview</h1>
      <DueCalendar />
    </main>
  );
}

/** Cards shown in a day before it folds the rest behind "+N more". */
const PER_DAY = 3;

const STATUS_LABEL: Record<DocRow["status"], string> = { open: "Open", released: "Released", blocked: "Blocked" };

const firstOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const monthKey = (d: Date) => iso(d).slice(0, 7);

function DueCalendar() {
  const { source } = useDataset();
  const rows = useRows();

  /** Invoices by due date (YYYY-MM-DD), largest amount first. */
  const { byDay, noDue, start } = useMemo(() => {
    const byDay = new Map<string, DocRow[]>();
    let noDue = 0;
    let latest: string | null = null;
    for (const r of rows) {
      const due = r.ds.due;
      if (!due) {
        noDue++;
        continue;
      }
      const list = byDay.get(due);
      if (list) list.push(r);
      else byDay.set(due, [r]);
      if (!latest || due > latest) latest = due;
    }
    byDay.forEach((l) => l.sort((a, b) => b.chf - a.chf));
    // The month to open on: the latest one with a fair number of invoices, so the calendar isn't near empty.
    const perMonth = new Map<string, number>();
    byDay.forEach((l, k) => perMonth.set(k.slice(0, 7), (perMonth.get(k.slice(0, 7)) ?? 0) + l.length));
    const months = [...perMonth.keys()].sort();
    const start = [...months].reverse().find((m) => (perMonth.get(m) ?? 0) >= 10) ?? latest?.slice(0, 7) ?? null;
    return { byDay, noDue, start };
  }, [rows]);

  /** The month picked with the arrows; until then, this month, or the start month if this one has no invoices. */
  const [picked, setPicked] = useState<Date | null>(null);
  /** The day whose "+N more" is unfolded. */
  const [openDay, setOpenDay] = useState<string | null>(null);
  const hasThisMonth = useMemo(() => [...byDay.keys()].some((k) => k.startsWith(monthKey(TODAY))), [byDay]);
  const startMonth = start ? D(`${start}-01`) : firstOf(TODAY);
  const month = picked ?? (hasThisMonth ? firstOf(TODAY) : startMonth);
  const show = (m: Date) => {
    setPicked(m);
    setOpenDay(null);
  };

  const gridStart = add(month, -((month.getDay() + 6) % 7));
  const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const weeks = Math.ceil((daysBetween(gridStart, monthEnd) + 1) / 7);
  const monthName = month.toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  const inMonth = [...byDay.entries()].filter(([k]) => k.startsWith(monthKey(month))).flatMap(([, l]) => l);
  const toPay = inMonth.filter((r) => r.decision === "pay");
  const toPayChf = toPay.reduce((a, r) => a + r.chf, 0);

  const cells = [];
  for (let r = 0; r < weeks; r++) {
    for (let c = 0; c < 7; c++) {
      const d = add(gridStart, r * 7 + c);
      const k = iso(d);
      const here = byDay.get(k) ?? [];
      const open = openDay === k;
      const shown = open ? here : here.slice(0, PER_DAY);
      const cls = ["pp-day"];
      if (d.getMonth() !== month.getMonth()) cls.push("is-out");
      if (!isBiz(d)) cls.push("is-off");
      if (+d === +TODAY) cls.push("is-today");
      cells.push(
        <div key={k} className={cls.join(" ")}>
          <div className="pp-day-h">
            <span className="pp-day-n">
              {d.getDate()}
              {d.getDate() === 1 ? " " + MO[d.getMonth()] : ""}
            </span>
            {+d === +TODAY && <span className="pp-tag">Today</span>}
          </div>
          {shown.map((x) => (
            <Link
              key={x.id}
              href={routes.invoice(x.id)}
              className={`pp-chip pp-inv ${x.decision === "pay" ? "is-pay" : "is-stop"}${x.status !== "open" ? " is-done" : ""}`}
              title={`${x.vendor} · ${x.number} · ${money(x.total, x.cur)} · ${x.decision === "pay" ? "Pay" : "Don't pay"} · ${STATUS_LABEL[x.status]}`}
            >
              <span className="pp-chip-v">{shortName(x.vendor)}</span>
              <span className="pp-chip-a num">{x.ds.noTotal ? "No total" : money(x.total, x.cur)}</span>
              <span className="pp-chip-a">
                {x.decision === "pay" ? "Pay" : "Don’t pay"}
                {x.status !== "open" && ` · ${STATUS_LABEL[x.status]}`}
              </span>
            </Link>
          ))}
          {here.length > PER_DAY && (
            <button type="button" className="pp-more" onClick={() => setOpenDay(open ? null : k)} aria-expanded={open}>
              {open ? "Show less" : `+${here.length - PER_DAY} more`}
            </button>
          )}
        </div>,
      );
    }
  }

  return (
    <section aria-labelledby="pp-c" className="pp-card pp-cal">
      <div className="pp-head">
        <div>
          <div className="pp-cal-nav">
            <h2 id="pp-c" className="pp-h">
              {monthName}
            </h2>
            <button type="button" className="pp-btn pp-nav-b" aria-label="Previous month" onClick={() => show(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
              ‹
            </button>
            <button type="button" className="pp-btn pp-nav-b" aria-label="Next month" onClick={() => show(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
              ›
            </button>
            {+month !== +startMonth && (
              <button type="button" className="pp-btn pp-nav-b" onClick={() => show(startMonth)}>
                Back to {startMonth.toLocaleDateString("en-GB", { month: "short", year: "numeric" })}
              </button>
            )}
          </div>
          <p className="pp-p num">
            {inMonth.length
              ? `${inMonth.length} invoice${inMonth.length === 1 ? "" : "s"} due, ${toPay.length} to pay (${money(toPayChf)})`
              : "No invoices due this month"}
            . The {sourceLabel(source).toLowerCase()}, as in the Inbox{noDue > 0 ? `; ${noDue} have no due date` : ""}.
          </p>
        </div>
        <div className="pp-cal-tools">
          <span className="pp-legend-i">
            <i className="pp-chip-k pp-inv is-pay" />
            Pay
          </span>
          <span className="pp-legend-i">
            <i className="pp-chip-k pp-inv is-stop" />
            Don’t pay
          </span>
        </div>
      </div>
      <div className="pp-cal-g" role="grid" aria-label={monthName}>
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => (
          <div key={w} className="pp-cal-hd">
            {w}
          </div>
        ))}
        {cells}
      </div>
    </section>
  );
}
