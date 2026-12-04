"use client";

import { useState } from "react";
import "./pay-plan.css";
import { MO, TODAY, fd, fdd, inWeeks, money, prevBiz, reasoning, reminders, type Plan, type PlanState, type Planned } from "./model";
import { planActions, usePlan } from "./store";
import { AmountInput, ICON, PlanToastHost } from "./ui";

/** When to pay each approved invoice, within the budget you set. */
export function PayPlanScreen() {
  const { p, R } = usePlan();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const sumWeekly = p.weekly.reduce((a, b) => a + (+b || 0), 0);
  const unscheduled = R.acc.filter((x) => x.how === "suggested");
  const over = sumWeekly - p.monthly;
  const rems = reminders(R, p);

  return (
    <main className="pp mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 max-[720px]:px-4">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">Pay plan</h1>
          <p className="m-0 mt-1 text-sm text-muted">When to pay each approved invoice, within the budget you set. Planned {fd(TODAY)}.</p>
        </div>
        <div className="pp-weights" aria-label="Priority weights">
          <span>Priority =</span>
          <b>{p.wDue}% due date</b>
          <input
            type="range"
            min={40}
            max={90}
            step={5}
            value={p.wDue}
            aria-label="Weight of the due date"
            onChange={(e) => planActions.setWeight(+e.target.value)}
          />
          <b>{100 - p.wDue}% amount</b>
        </div>
      </div>

      <section aria-labelledby="pp-bud" className="pp-card pp-budget">
        <div className="pp-head">
          <div>
            <h2 id="pp-bud" className="pp-h">
              Budget
            </h2>
            <p className="pp-p">What you can pay out each week. The plan never spends more than this.</p>
          </div>
          <div className="pp-month">
            <label htmlFor="pp-m">December</label>
            <AmountInput id="pp-m" value={p.monthly} step={500} onCommit={planActions.setMonthly} />
            <span className={"pp-sub num" + (over > 0 ? " pp-red" : "")}>
              {over > 0
                ? `Weeks add up to ${money(sumWeekly)}, ${money(over)} over the month`
                : `${money(R.monthUsed)} planned · ${money(Math.max(0, p.monthly - R.monthUsed))} left`}
            </span>
          </div>
        </div>
        <div className="pp-weeks">
          {R.wk.map((W) => {
            const free = W.budget - W.used;
            return (
              <div key={W.i} className="pp-wk">
                <label className="pp-wk-l" htmlFor={`pp-w${W.i}`}>
                  Week of {W.label}
                </label>
                <AmountInput id={`pp-w${W.i}`} value={p.weekly[W.i]} step={100} onCommit={(v) => planActions.setWeekly(W.i, v)} />
                <div className="pp-bar" role="img" aria-label={`${money(W.used)} of ${money(W.budget)} planned`}>
                  {W.items.map((x) => (
                    <i
                      key={x.id}
                      className={"pp-seg" + (x.how === "scheduled" ? " pp-seg-s" : "")}
                      style={{ width: `${W.budget ? Math.min(100, (x.chf / W.budget) * 100) : 0}%` }}
                      title={`${x.v} · ${money(x.chf)}`}
                    />
                  ))}
                </div>
                <div className="pp-wk-f">
                  <span>
                    {W.items.length} payment{W.items.length === 1 ? "" : "s"}
                  </span>
                  <span className={"num" + (free < 0 ? " pp-red" : "")}>{money(Math.max(0, free))} free</span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="pp-legend">
          <span>
            <i className="pp-seg pp-seg-s" />
            Scheduled
          </span>
          <span>
            <i className="pp-seg" />
            Suggested
          </span>
        </div>
      </section>

      <div className="pp-cols">
        <section aria-labelledby="pp-q" className="pp-card pp-queue">
          <div className="pp-head">
            <div>
              <h2 id="pp-q" className="pp-h">
                Priority queue <span className="mono text-[13px] text-muted">{R.acc.length}</span>
              </h2>
              <p className="pp-p">
                Only invoices the checks cleared. Highest priority picks its week first, then each gets the latest pay day that is on time and in budget.
              </p>
            </div>
            {unscheduled.length > 0 && (
              <button type="button" className="pp-btn pp-btn-s" onClick={planActions.scheduleAll}>
                {ICON.cal}Schedule all {unscheduled.length}
              </button>
            )}
          </div>
          <div className="pp-grid pp-th">
            <span>#</span>
            <span>Vendor and invoice</span>
            <span>Due</span>
            <span className="text-right">Amount</span>
            <span>Priority</span>
            <span>Suggested pay day</span>
            <span />
          </div>
          <ol className="pp-list">
            {R.acc.map((x) => (
              <QueueRow key={x.id} x={x} R={R} p={p} open={!!open[x.id]} onToggle={() => setOpen((o) => ({ ...o, [x.id]: !o[x.id] }))} />
            ))}
          </ol>
        </section>

        <aside className="pp-side">
          <section aria-labelledby="pp-r" className="pp-card">
            <div className="pp-head">
              <div>
                <h2 id="pp-r" className="pp-h">
                  {ICON.bell}Reminders
                </h2>
                <p className="pp-p">By email and in the app, to you and Lea M. (AP lead).</p>
              </div>
            </div>
            <label className="pp-lead">
              Send
              <select value={p.lead} onChange={(e) => planActions.setLead(+e.target.value)}>
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n} business day{n > 1 ? "s" : ""}
                  </option>
                ))}
              </select>
              before each pay day
            </label>
            <ol className="pp-rems">
              {rems.length === 0 && <li className="pp-p">Nothing planned.</li>}
              {rems.map((r) => (
                <li key={r.x.id} className={`pp-rem pp-rem-${r.kind}`}>
                  <span className="pp-rem-d">
                    {+r.when === +TODAY ? "Today" : fd(r.when)}
                    <small>{r.kind === "short" ? "now" : "09:00"}</small>
                  </span>
                  <div>
                    <p>
                      <b>{r.x.v}</b>
                      {r.kind === "short" && ` doesn’t fit the budget before it is due on ${fd(r.x.dueD)}.`}
                      {r.kind === "cancel" && r.x.day && ` is paid on ${fd(r.x.day)} (${money(r.x.chf)}). Cancel by ${fd(prevBiz(r.x.day))}, 17:00.`}
                      {r.kind === "pay" && r.x.day && ` should be paid on ${fd(r.x.day)} and isn’t scheduled yet.`}
                    </p>
                    {r.kind === "cancel" && (
                      <button type="button" className="pp-link" onClick={() => planActions.unschedule(r.x.id)}>
                        Cancel payment
                      </button>
                    )}
                    {r.kind === "pay" && (
                      <button type="button" className="pp-link" onClick={() => planActions.schedule(r.x.id)}>
                        Schedule now
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>
          <section aria-labelledby="pp-o" className="pp-card">
            <div className="pp-head">
              <div>
                <h2 id="pp-o" className="pp-h">
                  Not in the plan <span className="mono text-[13px] text-muted">{R.out.length}</span>
                </h2>
                <p className="pp-p">Never scheduled until a decision clears them.</p>
              </div>
            </div>
            <ul className="pp-out">
              {R.out.map((x) => (
                <li key={x.id}>
                  <span className="pp-v">{x.v}</span>
                  <span className="num">{money(x.amt, x.cur)}</span>
                  <span className="pp-sub">{x.reason}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
      <PlanToastHost />
    </main>
  );
}

function QueueRow({ x, R, p, open, onToggle }: { x: Planned; R: Plan; p: PlanState; open: boolean; onToggle: () => void }) {
  let when, act;
  if (x.how === "short" || !x.day || !x.winFrom) {
    when = (
      <>
        <span className="pp-date pp-red">Doesn’t fit</span>
        <span className="pp-sub">
          short {money(x.short ?? 0)} before {fd(x.dueD)}
        </span>
      </>
    );
    act = (
      <button type="button" className="pp-btn pp-btn-s" onClick={() => planActions.raise(x.id)}>
        Raise week {x.best ? x.best.W.label : ""}
      </button>
    );
  } else {
    const winTxt =
      +x.winFrom === +x.day ? `${x.day.getDate()} ${MO[x.day.getMonth()]} only` : `${x.winFrom.getDate()}–${x.day.getDate()} ${MO[x.day.getMonth()]}`;
    when = (
      <>
        <span className="pp-date">{fd(x.day)}</span>
        <span className="pp-sub">{inWeeks(x.day)}</span>
        <span className="pp-sub">window {winTxt}</span>
      </>
    );
    act =
      x.how === "scheduled" ? (
        <>
          <span className="pp-done">{ICON.ok}Scheduled</span>
          <button type="button" className="pp-btn pp-btn-g" onClick={() => planActions.unschedule(x.id)}>
            Cancel
          </button>
        </>
      ) : (
        <button type="button" className="pp-btn pp-btn-p" onClick={() => planActions.schedule(x.id)}>
          {ICON.cal}Schedule {inWeeks(x.day)}
        </button>
      );
  }
  return (
    <li className={"pp-row" + (x.how === "scheduled" ? " is-sched" : "") + (open ? " is-open" : "")}>
      <div className="pp-grid">
        <span className="pp-rank mono">{x.rank}</span>
        <span className="min-w-0">
          <span className="pp-v">{x.v}</span>
          <span className="pp-sub">{x.no}</span>
        </span>
        <span>
          <span className="num">{fdd(x.dueD)}</span>
          <span className="pp-sub">in {x.left} days</span>
        </span>
        <span className="text-right">
          <span className="num pp-amt">{money(x.amt, x.cur)}</span>
          {x.cur === "EUR" && <span className="pp-sub num">≈ {money(x.chf)}</span>}
        </span>
        <span className="pp-score" title={`Priority ${x.score} of 100`}>
          <span className="pp-meter">
            <i style={{ width: `${x.score}%` }} />
          </span>
          <span className="num mono">{x.score}</span>
        </span>
        <span>{when}</span>
        <span className="pp-act">{act}</span>
      </div>
      <div className="pp-why-row">
        <button type="button" className="pp-why-t" aria-expanded={open} onClick={onToggle}>
          {ICON.why}
          {open ? "Hide reasoning" : "Show reasoning"}
          {ICON.chev}
        </button>
      </div>
      {open && (
        <ol className="pp-why" aria-label={`Reasoning for ${x.v}`}>
          {reasoning(x, R, p).map((s, i) => (
            <li key={s.h}>
              <span className="pp-step mono">{i + 1}</span>
              <div>
                <b className="pp-step-h">{s.h}</b>
                {s.kind === "text" ? (
                  <div>
                    {s.parts.map((part, k) =>
                      typeof part === "string" ? (
                        part
                      ) : (
                        <b key={k} className={part.red ? "pp-red" : undefined}>
                          {part.b}
                        </b>
                      ),
                    )}
                  </div>
                ) : (
                  <div>
                    {s.intro}
                    <ul className="pp-trace">
                      {s.rows.map((r) => (
                        <li key={r.label} className={`pp-tr pp-tr-${r.cls}`}>
                          <span>{r.label}</span>
                          <span>{r.text}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}
