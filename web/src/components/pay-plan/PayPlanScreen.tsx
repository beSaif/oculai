"use client";

import { say } from "@/lib/dataset";
import Link from "next/link";
import type { ReactNode } from "react";
import { useLocale, useT, type Locale, type T } from "@/lib/i18n";
import { routes } from "@/lib/routes";
import "./pay-plan.css";
import { TODAY, fd, money, monthShort, prevBiz, reminders, sum, type Group, type Planned } from "./model";
import { planActions, usePlan } from "./store";
import { ICON, PlanToastHost } from "./ui";

/** Pay only what's due: this week's payments, and the cash that can wait. */
export function PayPlanScreen() {
  const t = useT();
  const locale = useLocale();
  const f = (d: Date) => fd(d, locale);
  const { p, R } = usePlan();
  const rems = reminders(R, p);
  const toSchedule = R.now.filter((x) => x.how === "suggested").length;
  const count = (n: number) => (n === 1 ? t("1 invoice") : t("{n} invoices", { n }));
  // "7–11 Dec" (de: 7.–11. Dez.), built by hand: Intl's ranges differ between the server and the browser.
  const [d1, d2] = [R.week.from.getDate(), R.week.to.getDate()];
  const weekDates = (locale === "de" ? `${d1}.–${d2}.` : `${d1}–${d2}`) + " " + monthShort(R.week.to, locale);

  return (
    <main className="pp mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 max-[720px]:px-4">
      <div className="mb-5">
        <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">{t("Pay plan")}</h1>
        <p className="pp-lede">{t("Pay only what’s due. Your cash stays with you.")}</p>
      </div>

      <div className="pp-groups">
        <GroupCard
          group="now"
          title={t("Pay this week")}
          sub={weekDates}
          big={money(sum(R.now))}
          small={count(R.now.length)}
          action={
            toSchedule > 0 && (
              <button type="button" className="pp-btn pp-btn-s" onClick={planActions.scheduleWeek}>
                {ICON.cal}
                {t("Schedule all")}
              </button>
            )
          }
          items={R.now}
          empty={t("Nothing is due this week.")}
          t={t}
          locale={locale}
        />
        <GroupCard
          group="wait"
          title={t("Can wait")}
          big={money(sum(R.wait))}
          small={t("stays in your account")}
          items={R.wait}
          empty={t("Nothing can wait.")}
          t={t}
          locale={locale}
        />
      </div>

      <div className="pp-side">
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
                  <small>09:00</small>
                </span>
                <div>
                  <p>
                    {r.kind === "cancel"
                      ? boldV(t("{v} is paid on {day} ({chf}). Cancel by {by}, 17:00.", { day: f(r.x.day), chf: money(r.x.chf), by: f(prevBiz(r.x.day)) }), r.x.v)
                      : boldV(t("{v} should be paid on {day} and isn’t scheduled yet.", { day: f(r.x.day) }), r.x.v)}
                  </p>
                  {r.kind === "cancel" ? (
                    <button type="button" className="pp-link" onClick={() => planActions.unschedule(r.x.id)}>
                      {t("Cancel payment")}
                    </button>
                  ) : (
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

function GroupCard({
  group,
  title,
  sub,
  big,
  small,
  action,
  items,
  empty,
  t,
  locale,
}: {
  group: Group;
  title: string;
  sub?: string;
  big: string;
  small: string;
  action?: ReactNode;
  items: Planned[];
  empty?: string;
  t: T;
  locale: Locale;
}) {
  const id = `pp-${group}`;
  return (
    <section aria-labelledby={id} className={`pp-card pp-group pp-g-${group}`} data-group={group}>
      <div className="pp-head">
        <h2 id={id} className="pp-h">
          {title} {sub && <small>{sub}</small>}
        </h2>
        <div className="pp-fig">
          <div className="pp-fig-n" data-fig={group}>
            <b>{big}</b>
            <span>{small}</span>
          </div>
          {action}
        </div>
      </div>
      {items.length === 0 ? (
        <p className="pp-empty">{empty}</p>
      ) : (
        <ol className="pp-list">
          {items.map((x) => (
            <Row key={x.id} x={x} t={t} locale={locale} />
          ))}
        </ol>
      )}
    </section>
  );
}

function Row({ x, t, locale }: { x: Planned; t: T; locale: Locale }) {
  const f = (d: Date) => fd(d, locale);
  // One date: the pay day.
  const line = t("Pay {day}", { day: f(x.day) });
  return (
    <li className={"pp-row" + (x.how === "scheduled" ? " is-sched" : "")}>
      <span className="min-w-0">
        <Link href={routes.invoice(x.id)} className="pp-v lnk">
          {x.v}
        </Link>
        <span className="pp-sub">{x.no}</span>
      </span>
      <span className="pp-line">{line}</span>
      <span className="text-right">
        <span className="num pp-amt">{money(x.amt, x.cur)}</span>
        {x.cur === "EUR" && <span className="pp-sub num">≈ {money(x.chf)}</span>}
      </span>
      <span className="pp-act">
        {x.how === "scheduled" ? (
          <>
            <span className="pp-done">
              {ICON.ok}
              {t("Scheduled")}
            </span>
            <button type="button" className="pp-btn pp-btn-g" onClick={() => planActions.unschedule(x.id)}>
              {t("Cancel")}
            </button>
          </>
        ) : (
          <button type="button" className={"pp-btn " + (x.group === "now" ? "pp-btn-p" : "pp-btn-s")} onClick={() => planActions.schedule(x.id)}>
            {ICON.cal}
            {t("Schedule")}
          </button>
        )}
      </span>
    </li>
  );
}
