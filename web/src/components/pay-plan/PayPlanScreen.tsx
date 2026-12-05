"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useLocale, useT, type Locale, type T } from "@/lib/i18n";
import { routes } from "@/lib/routes";
import "./pay-plan.css";
import { fd, money, monthShort, sum, type Group, type Planned } from "./model";
import { planActions, usePlan } from "./store";
import { ICON, PlanToastHost } from "./ui";

/** Pay only what's due: this week's payments, and the cash that can wait. */
export function PayPlanScreen() {
  const t = useT();
  const locale = useLocale();
  const { R } = usePlan();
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

      <PlanToastHost />
    </main>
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
