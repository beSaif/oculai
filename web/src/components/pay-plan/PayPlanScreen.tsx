"use client";

import { say } from "@/lib/dataset";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useLocale, useT, type Locale, type T } from "@/lib/i18n";
import { routes } from "@/lib/routes";
import "./pay-plan.css";
import { TODAY, fd, fdd, inDays, inWeeks, money, prevBiz, reasoning, reminders, weekLabel, type Plan, type PlanState, type Planned } from "./model";
import { planActions, usePlan } from "./store";
import { AmountInput, ICON, PlanToastHost } from "./ui";

/** When to pay each approved invoice, within the budget you set. */
export function PayPlanScreen() {
  const t = useT();
  const locale = useLocale();
  const f = (d: Date) => fd(d, locale);
  const { p, R } = usePlan();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const sumWeekly = p.weekly.reduce((a, b) => a + (+b || 0), 0);
  const unscheduled = R.acc.filter((x) => x.how === "suggested");
  const over = sumWeekly - p.monthly;
  const rems = reminders(R, p);

  return (
    <main className="pp mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 max-[720px]:px-4">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">{t("Pay plan")}</h1>
        <div className="pp-weights" aria-label={t("Priority weights")}>
          <span>{t("Priority =")}</span>
          <b>{t("{n}% due date", { n: p.wDue })}</b>
          <input
            type="range"
            min={40}
            max={90}
            step={5}
            value={p.wDue}
            aria-label={t("Weight of the due date")}
            onChange={(e) => planActions.setWeight(+e.target.value)}
          />
          <b>{t("{n}% amount", { n: 100 - p.wDue })}</b>
        </div>
      </div>

      <section aria-labelledby="pp-bud" className="pp-card pp-budget">
        <div className="pp-head">
          <h2 id="pp-bud" className="pp-h">
            {t("Budget")}
          </h2>
          <div className="pp-month">
            <label htmlFor="pp-m">{t("December")}</label>
            <AmountInput id="pp-m" value={p.monthly} step={500} onCommit={planActions.setMonthly} />
            <span className={"pp-sub num" + (over > 0 ? " pp-red" : "")}>
              {over > 0
                ? t("Weeks add up to {sum}, {over} over the month", { sum: money(sumWeekly), over: money(over) })
                : t("{planned} planned · {left} left", { planned: money(R.monthUsed), left: money(Math.max(0, p.monthly - R.monthUsed)) })}
            </span>
          </div>
        </div>
        <div className="pp-weeks">
          {R.wk.map((W) => {
            const free = W.budget - W.used;
            return (
              <div key={W.i} className="pp-wk">
                <label className="pp-wk-l" htmlFor={`pp-w${W.i}`}>
                  {t("Week of {week}", { week: weekLabel(W, locale) })}
                </label>
                <AmountInput id={`pp-w${W.i}`} value={p.weekly[W.i]} step={100} onCommit={(v) => planActions.setWeekly(W.i, v)} />
                <div className="pp-bar" role="img" aria-label={t("{used} of {budget} planned", { used: money(W.used), budget: money(W.budget) })}>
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
                  <span>{W.items.length === 1 ? t("1 payment") : t("{n} payments", { n: W.items.length })}</span>
                  <span className={"num" + (free < 0 ? " pp-red" : "")}>{t("{n} free", { n: money(Math.max(0, free)) })}</span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="pp-legend">
          <span>
            <i className="pp-seg pp-seg-s" />
            {t("Scheduled")}
          </span>
          <span>
            <i className="pp-seg" />
            {t("Suggested")}
          </span>
        </div>
      </section>

      <div className="pp-cols">
        <section aria-labelledby="pp-q" className="pp-card pp-queue">
          <div className="pp-head">
            <h2 id="pp-q" className="pp-h">
              {t("Priority queue")} <span className="mono text-[13px] text-muted">{R.acc.length}</span>
            </h2>
            {unscheduled.length > 0 && (
              <button type="button" className="pp-btn pp-btn-s" onClick={planActions.scheduleAll}>
                {ICON.cal}
                {t("Schedule all {n}", { n: unscheduled.length })}
              </button>
            )}
          </div>
          <div className="pp-grid pp-th">
            <span>#</span>
            <span>{t("Vendor and invoice")}</span>
            <span>{t("Due")}</span>
            <span className="text-right">{t("Amount")}</span>
            <span>{t("Priority")}</span>
            <span>{t("Suggested pay day")}</span>
            <span />
          </div>
          <ol className="pp-list">
            {R.acc.map((x) => (
              <QueueRow key={x.id} x={x} R={R} p={p} t={t} locale={locale} open={!!open[x.id]} onToggle={() => setOpen((o) => ({ ...o, [x.id]: !o[x.id] }))} />
            ))}
          </ol>
        </section>

        <aside className="pp-side">
          <section aria-labelledby="pp-r" className="pp-card">
            <div className="pp-head">
              <h2 id="pp-r" className="pp-h">
                {ICON.bell}
                {t("Reminders")}
              </h2>
            </div>
            <label className="pp-lead">
              {t("Send")}
              <select value={p.lead} onChange={(e) => planActions.setLead(+e.target.value)}>
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? t("1 business day") : t("{n} business days", { n })}
                  </option>
                ))}
              </select>
              {t("before each pay day")}
            </label>
            <ol className="pp-rems">
              {rems.length === 0 && <li className="pp-p">{t("Nothing planned.")}</li>}
              {rems.map((r) => (
                <li key={r.x.id} className={`pp-rem pp-rem-${r.kind}`}>
                  <span className="pp-rem-d">
                    {+r.when === +TODAY ? t("Today") : f(r.when)}
                    <small>{r.kind === "short" ? t("now") : "09:00"}</small>
                  </span>
                  <div>
                    <p>
                      {r.kind === "short" && boldV(t("{v} doesn’t fit the budget before it is due on {due}.", { due: f(r.x.dueD) }), r.x.v)}
                      {r.kind === "cancel" &&
                        r.x.day &&
                        boldV(t("{v} is paid on {day} ({chf}). Cancel by {by}, 17:00.", { day: f(r.x.day), chf: money(r.x.chf), by: f(prevBiz(r.x.day)) }), r.x.v)}
                      {r.kind === "pay" && r.x.day && boldV(t("{v} should be paid on {day} and isn’t scheduled yet.", { day: f(r.x.day) }), r.x.v)}
                    </p>
                    {r.kind === "cancel" && (
                      <button type="button" className="pp-link" onClick={() => planActions.unschedule(r.x.id)}>
                        {t("Cancel payment")}
                      </button>
                    )}
                    {r.kind === "pay" && (
                      <button type="button" className="pp-link" onClick={() => planActions.schedule(r.x.id)}>
                        {t("Schedule now")}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>
          <section aria-labelledby="pp-o" className="pp-card">
            <div className="pp-head">
              <h2 id="pp-o" className="pp-h">
                {t("Not in the plan")} <span className="mono text-[13px] text-muted">{R.out.length}</span>
              </h2>
            </div>
            <ul className="pp-out">
              {R.out.map((x) => (
                <li key={x.id}>
                  <Link href={routes.invoice(x.id)} className="pp-v lnk">
                    {x.v}
                  </Link>
                  <span className="num">{money(x.amt, x.cur)}</span>
                  <span className="pp-sub">{t("Don’t pay: {reason}", { reason: locale === "en" ? x.reason : say(x.whyMsg, t) })}</span>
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

/** Renders a translated sentence with the vendor name `{v}` in bold. */
function boldV(s: string, v: string): ReactNode {
  const [a, z = ""] = s.split("{v}");
  return (
    <>
      {a}
      <b>{v}</b>
      {z}
    </>
  );
}

function QueueRow({
  x,
  R,
  p,
  t,
  locale,
  open,
  onToggle,
}: {
  x: Planned;
  R: Plan;
  p: PlanState;
  t: T;
  locale: Locale;
  open: boolean;
  onToggle: () => void;
}) {
  const f = (d: Date) => fd(d, locale);
  let when, act;
  if (x.how === "short" || !x.day || !x.winFrom) {
    when = (
      <>
        <span className="pp-date pp-red">{t("Doesn’t fit")}</span>
        <span className="pp-sub">{t("short {n} before {due}", { n: money(x.short ?? 0), due: f(x.dueD) })}</span>
      </>
    );
    act = (
      <button type="button" className="pp-btn pp-btn-s" onClick={() => planActions.raise(x.id)}>
        {x.best ? t("Raise week {week}", { week: weekLabel(x.best.W, locale) }) : t("Raise week")}
      </button>
    );
  } else {
    when = (
      <>
        <span className="pp-date">{f(x.day)}</span>
        <span className="pp-sub">{inWeeks(x.day, t)}</span>
      </>
    );
    act =
      x.how === "scheduled" ? (
        <>
          <span className="pp-done">{ICON.ok}
            {t("Scheduled")}
          </span>
          <button type="button" className="pp-btn pp-btn-g" onClick={() => planActions.unschedule(x.id)}>
            {t("Cancel")}
          </button>
        </>
      ) : (
        <button type="button" className="pp-btn pp-btn-p" onClick={() => planActions.schedule(x.id)}>
          {ICON.cal}
          {t("Schedule {when}", { when: inWeeks(x.day, t) })}
        </button>
      );
  }
  return (
    <li className={"pp-row" + (x.how === "scheduled" ? " is-sched" : "") + (open ? " is-open" : "")}>
      <div className="pp-grid">
        <span className="pp-rank mono">{x.rank}</span>
        <span className="min-w-0">
          <Link href={routes.invoice(x.id)} className="pp-v lnk">
            {x.v}
          </Link>
          <span className="pp-sub">{x.no}</span>
        </span>
        <span>
          <span className="num">{fdd(x.dueD)}</span>
          <span className="pp-sub">{inDays(x.left, t)}</span>
        </span>
        <span className="text-right">
          <span className="num pp-amt">{money(x.amt, x.cur)}</span>
          {x.cur === "EUR" && <span className="pp-sub num">≈ {money(x.chf)}</span>}
        </span>
        <span className="pp-score" title={t("Priority {n} of 100", { n: x.score })}>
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
          {open ? t("Hide reasoning") : t("Show reasoning")}
          {ICON.chev}
        </button>
      </div>
      {open && (
        <ol className="pp-why" aria-label={t("Reasoning for {v}", { v: x.v })}>
          {reasoning(x, R, p, t, locale).map((s, i) => (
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
