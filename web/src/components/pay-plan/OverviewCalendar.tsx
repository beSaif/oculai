"use client";

import { useEffect, useState } from "react";
import { PLAN_HOLIDAYS } from "@/data/pay-plan";
import "./pay-plan.css";
import { D, MO, TODAY, add, daysBetween, fd, fitOn, iso, isBiz, money, prevBiz, shortName, validDays, type Plan, type PlanState, type Planned } from "./model";
import { planActions, usePlan } from "./store";
import { ICON, PlanToastHost } from "./ui";

/** Overview: every payment on one calendar, next to its due date and the week’s budget. */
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
  /** The payment whose card is open, and the day picked in it (not saved yet). */
  const [pop, setPop] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  /** The payment being dragged and the days it may land on. */
  const [drag, setDrag] = useState<{ id: string; ok: Set<string> } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  /** The month on screen, as its first day. Opens on this month. */
  const [month, setMonth] = useState(() => new Date(TODAY.getFullYear(), TODAY.getMonth(), 1));
  const goMonth = (n: number) => {
    setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
    close();
  };
  const isThisMonth = month.getFullYear() === TODAY.getFullYear() && month.getMonth() === TODAY.getMonth();
  // The grid starts on the Monday on or before the 1st and runs to the Sunday after the last day.
  const gridStart = add(month, -((month.getDay() + 6) % 7));
  const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const rows = Math.ceil((daysBetween(gridStart, monthEnd) + 1) / 7);
  const monthName = month.toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  const close = () => {
    setPop(null);
    setDraft(null);
  };

  // A click outside the open card closes it; so does Escape.
  useEffect(() => {
    if (!pop) return;
    const down = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest(".pp-pop, [data-chip]")) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [pop]);

  const items = R.acc.filter((x) => x.day && (x.how === "scheduled" || p.ghosts));
  const nSched = R.acc.filter((x) => x.how === "scheduled").length;

  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < 7; c++) {
      const d = add(gridStart, r * 7 + c);
      const k = iso(d);
      const here = items.filter((x) => x.day && +x.day === +d);
      const dues = R.acc.filter((x) => +x.dueD === +d);
      const cls = ["pp-day"];
      if (d.getMonth() !== month.getMonth()) cls.push("is-out");
      if (!isBiz(d)) cls.push("is-off");
      if (+d === +TODAY) cls.push("is-today");
      if (drag) cls.push(drag.ok.has(k) ? "can-drop" : "no-drop");
      if (drag && over === k) cls.push("is-over");
      const open = here.find((x) => x.id === pop);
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
            close();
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
            <button
              key={x.id}
              type="button"
              data-chip={x.id}
              draggable
              className={"pp-chip" + (x.how === "scheduled" ? " is-s" : "") + (pop === x.id ? " is-on" : "")}
              title={`${x.v} · ${money(x.amt, x.cur)}`}
              onClick={() => {
                setPop(pop === x.id ? null : x.id);
                setDraft(null);
              }}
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
            </button>
          ))}
          {dues.map((x) => (
            <span key={x.id} className="pp-due" title={`${x.v} is due`}>
              Due · {shortName(x.v)}
            </span>
          ))}
          {open && <PayCard x={open} R={R} p={p} col={c} draft={draft} setDraft={setDraft} onClose={close} />}
        </div>,
      );
    }
    const W = R.wk.find((W) => +W.s === +add(gridStart, r * 7));
    cells.push(
      W ? (
        <div key={`w${r}`} className="pp-cal-w">
          <span className="pp-sub">Week budget</span>
          <span className={"num" + (W.used > W.budget + 0.005 ? " pp-red" : "")}>{money(W.used).replace("CHF ", "")}</span>
          <span className="pp-sub num">of {money(W.budget)}</span>
          <span className="pp-bar">
            <i className="pp-seg pp-seg-s" style={{ width: `${W.budget ? Math.min(100, (W.used / W.budget) * 100) : 0}%` }} />
          </span>
        </div>
      ) : (
        <div key={`w${r}`} className="pp-cal-w">
          <span className="pp-sub">Not planned</span>
        </div>
      ),
    );
  }

  return (
    <section aria-labelledby="pp-c" className={"pp-card pp-cal" + (drag ? " is-dragging" : "")}>
      <div className="pp-head">
        <div className="pp-cal-nav">
          <h2 id="pp-c" className="pp-h">
            {monthName} <span className="mono text-[13px] text-muted">{nSched} scheduled</span>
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
          <span className="pp-legend-i">
            <i className="pp-due-k" />
            Due date
          </span>
        </div>
      </div>
      <div className="pp-cal-g" role="grid" aria-label={monthName}>
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => (
          <div key={w} className="pp-cal-hd">
            {w}
          </div>
        ))}
        <div className="pp-cal-hd">Week</div>
        {cells}
      </div>
    </section>
  );
}

/** The card a calendar payment opens: pick another day, schedule, move or cancel it. */
function PayCard({
  x,
  R,
  p,
  col,
  draft,
  setDraft,
  onClose,
}: {
  x: Planned;
  R: Plan;
  p: PlanState;
  col: number;
  draft: string | null;
  setDraft: (d: string) => void;
  onClose: () => void;
}) {
  const days = validDays(x);
  const day = x.day as Date;
  const cur = draft && days.some((d) => iso(d) === draft) ? D(draft) : day;
  const f = fitOn(x, cur, R);
  const changed = x.how !== "scheduled" || iso(cur) !== iso(day);
  const reminder = prevBiz(cur, p.lead) < TODAY ? TODAY : prevBiz(cur, p.lead);
  return (
    <div className={"pp-pop" + (col >= 4 ? " pp-pop-r" : "")} role="dialog" aria-label={`Payment to ${x.v}`}>
      <div className="pp-pop-h">
        <div>
          <span className="pp-v">{x.v}</span>
          <span className="pp-sub">
            {x.no} · due {fd(x.dueD)}
          </span>
        </div>
        <button type="button" className="pp-x" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="pp-pop-amt num">
        {money(x.amt, x.cur)}
        {x.cur === "EUR" && (
          <span className="pp-sub" style={{ display: "inline" }}>
            {" "}
            ≈ {money(x.chf)}
          </span>
        )}
      </div>
      <div className={"pp-pop-st" + (x.how === "scheduled" ? " is-s" : "")}>
        {x.how === "scheduled" ? (
          <>
            {ICON.ok}Scheduled for {fd(day)}
          </>
        ) : (
          `Suggested for ${fd(day)}, not scheduled yet`
        )}
      </div>
      <label className="pp-pop-l" htmlFor="pp-day">
        Pay on
      </label>
      <select id="pp-day" value={iso(cur)} onChange={(e) => setDraft(e.target.value)}>
        {days.map((d) => {
          const ff = fitOn(x, d, R);
          const tag = ff.ok ? "fits the budget" : `over by ${money(x.chf - Math.max(0, ff.free))}`;
          return (
            <option key={iso(d)} value={iso(d)}>
              {fd(d)} · {tag}
              {+d === +x.latest ? " · last day" : ""}
            </option>
          );
        })}
      </select>
      <p className={"pp-pop-fit" + (f.ok ? "" : " pp-red")}>
        {f.ok
          ? `Week of ${f.W?.label}: ${money(f.free)} free, ${money(f.free - x.chf)} left after this.`
          : `Week of ${f.W ? f.W.label : ""} has ${money(Math.max(0, f.free))} free: ${money(x.chf - Math.max(0, f.free))} over its budget.`}{" "}
        Reminder {fd(reminder)}, 09:00.
      </p>
      <div className="pp-pop-a">
        {changed && (
          <button
            type="button"
            className="pp-btn pp-btn-p"
            onClick={() => {
              planActions.moveTo(x.id, iso(cur));
              onClose();
            }}
          >
            {ICON.cal}
            {x.how === "scheduled" ? "Move to " + fd(cur) : "Schedule " + fd(cur)}
          </button>
        )}
        {x.how === "scheduled" && (
          <button type="button" className="pp-btn pp-btn-d" onClick={() => planActions.unschedule(x.id)}>
            Cancel payment
          </button>
        )}
      </div>
    </div>
  );
}
