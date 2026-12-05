"use client";

import Link from "next/link";
import { useState } from "react";
import { PLAN_HOLIDAYS } from "@/data/pay-plan";
import "./pay-plan.css";
import { routes } from "@/lib/routes";
import { MO, TODAY, add, daysBetween, iso, isBiz, money, shortName, validDays } from "./model";
import { planActions, usePlan } from "./store";
import { PlanToastHost } from "./ui";

/** Overview: every payment on one calendar, next to its due date. */
export function OverviewScreen() {
  return (
    <main className="pp mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 max-[720px]:px-4">
      <h1 className="m-0 mb-5 text-[28px] leading-9 font-medium text-ink">Overview</h1>
      <PayCalendar />
      <PlanToastHost />
    </main>
  );
}

function PayCalendar() {
  const { p, R } = usePlan();
  /** The payment being dragged and the days it may land on. */
  const [drag, setDrag] = useState<{ id: string; ok: Set<string> } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  /** The month on screen, as its first day. Opens on this month. */
  const [month, setMonth] = useState(() => new Date(TODAY.getFullYear(), TODAY.getMonth(), 1));
  const goMonth = (n: number) => {
    setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  };
  const isThisMonth = month.getFullYear() === TODAY.getFullYear() && month.getMonth() === TODAY.getMonth();
  // The grid starts on the Monday on or before the 1st and runs to the Sunday after the last day.
  const gridStart = add(month, -((month.getDay() + 6) % 7));
  const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const rows = Math.ceil((daysBetween(gridStart, monthEnd) + 1) / 7);
  const monthName = month.toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  const items = R.acc.filter((x) => x.day && (x.how === "scheduled" || p.ghosts));

  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < 7; c++) {
      const d = add(gridStart, r * 7 + c);
      const k = iso(d);
      const here = items.filter((x) => x.day && +x.day === +d);
      // A due date gets its own line only when the invoice has no card on the calendar.
      const dues = R.acc.filter((x) => +x.dueD === +d && !items.includes(x));
      const cls = ["pp-day"];
      if (d.getMonth() !== month.getMonth()) cls.push("is-out");
      if (!isBiz(d)) cls.push("is-off");
      if (+d === +TODAY) cls.push("is-today");
      if (drag) cls.push(drag.ok.has(k) ? "can-drop" : "no-drop");
      if (drag && over === k) cls.push("is-over");
      const canDrop = !!drag && drag.ok.has(k);
      cells.push(
        <div
          key={k}
          className={cls.join(" ")}
          onDragOver={(e) => {
            if (!canDrop) return;
            e.preventDefault();
            if (over !== k) setOver(k);
          }}
          onDragLeave={() => over === k && setOver(null)}
          onDrop={(e) => {
            if (!drag || !canDrop) return;
            e.preventDefault();
            const id = drag.id;
            setDrag(null);
            setOver(null);
            planActions.moveTo(id, k);
          }}
        >
          <div className="pp-day-h">
            <span className="pp-day-n">
              {d.getDate()}
              {d.getDate() === 1 ? " " + MO[d.getMonth()] : ""}
            </span>
            {+d === +TODAY ? <span className="pp-tag">Today</span> : PLAN_HOLIDAYS.has(k) ? <span className="pp-tag">Holiday</span> : null}
          </div>
          {here.map((x) => (
            <Link
              key={x.id}
              href={routes.invoice(x.id)}
              data-chip={x.id}
              draggable
              className={"pp-chip" + (x.how === "scheduled" ? " is-s" : "")}
              title={`${x.v} · ${x.no} · ${money(x.amt, x.cur)}. Open the invoice, or drag to another day.`}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", x.id);
                setDrag({ id: x.id, ok: new Set(validDays(x).map(iso)) });
              }}
              onDragEnd={() => {
                setDrag(null);
                setOver(null);
              }}
            >
              <span className="pp-chip-v">{shortName(x.v)}</span>
              <span className="pp-chip-a num">{money(x.amt, x.cur)}</span>
              <span className="pp-chip-a num">
                Due {x.dueD.getDate()} {MO[x.dueD.getMonth()]}
              </span>
            </Link>
          ))}
          {dues.map((x) => (
            <span key={x.id} className="pp-due" title={`${x.v} is due`}>
              Due · {shortName(x.v)}
            </span>
          ))}
        </div>,
      );
    }
  }

  return (
    <section aria-labelledby="pp-c" className={"pp-card pp-cal" + (drag ? " is-dragging" : "")}>
      <div className="pp-head">
        <div className="pp-cal-nav">
          <h2 id="pp-c" className="pp-h">
            {monthName}
          </h2>
          <button type="button" className="pp-btn pp-nav-b" aria-label="Previous month" onClick={() => goMonth(-1)}>
            ‹
          </button>
          <button type="button" className="pp-btn pp-nav-b" aria-label="Next month" onClick={() => goMonth(1)}>
            ›
          </button>
          {!isThisMonth && (
            <button type="button" className="pp-btn pp-nav-b" onClick={() => goMonth((TODAY.getFullYear() - month.getFullYear()) * 12 + TODAY.getMonth() - month.getMonth())}>
              Today
            </button>
          )}
        </div>
        <div className="pp-cal-tools">
          <span className="pp-legend-i">
            <i className="pp-chip-k is-s" />
            Scheduled
          </span>
          <label className="pp-legend-i">
            <input type="checkbox" checked={p.ghosts} onChange={(e) => planActions.setGhosts(e.target.checked)} />
            <i className="pp-chip-k" />
            Suggested
          </label>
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
