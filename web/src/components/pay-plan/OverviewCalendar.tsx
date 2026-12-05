"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { DocRow } from "@/lib/dataset";
import { useRows } from "@/lib/dataset-store";
import { DATE_LOCALE, useLocale, useT, type Locale } from "@/lib/i18n";
import { routes } from "@/lib/routes";
import "./pay-plan.css";
import { D, TODAY, add, daysBetween, iso, isBiz, money, monthShort, shortName } from "./model";
import { setPayDate, usePayDates } from "./pay-dates";

/** Overview: every invoice of the data set shown in the Inbox, on its due date. */
export function OverviewScreen() {
  const t = useT();
  return (
    <main className="pp mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 max-[720px]:px-4">
      <h1 className="m-0 mb-5 text-[28px] leading-9 font-medium text-ink">{t("Overview")}</h1>
      <DueCalendar />
    </main>
  );
}

/** Cards shown in a day before it folds the rest behind "+N more". */
const PER_DAY = 3;

const STATUS_LABEL: Record<DocRow["status"], string> = { open: "Open", released: "Released", blocked: "Blocked" };

/** Column heads, Monday first. */
const WEEKDAYS: Record<Locale, readonly string[]> = {
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  de: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"],
  fr: ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."],
};

const firstOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const monthKey = (d: Date) => iso(d).slice(0, 7);

function DueCalendar() {
  const t = useT();
  const locale = useLocale();
  const rows = useRows();
  const payDates = usePayDates();
  /** The Pay invoice being dragged. */
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  /** Invoices by the day they sit on: the pay date set by dragging, else the due date. Largest amount first. */
  const { byDay, start } = useMemo(() => {
    const byDay = new Map<string, DocRow[]>();
    let latest: string | null = null;
    for (const r of rows) {
      const due = r.ds.due;
      if (!due) continue;
      const day = (r.decision === "pay" && payDates[r.id]) || due;
      const list = byDay.get(day);
      if (list) list.push(r);
      else byDay.set(day, [r]);
      if (!latest || due > latest) latest = due;
    }
    byDay.forEach((l) => l.sort((a, b) => b.chf - a.chf));
    // The month to open on: the latest one with a fair number of invoices, so the calendar isn't near empty.
    const perMonth = new Map<string, number>();
    byDay.forEach((l, k) => perMonth.set(k.slice(0, 7), (perMonth.get(k.slice(0, 7)) ?? 0) + l.length));
    const months = [...perMonth.keys()].sort();
    const start = [...months].reverse().find((m) => (perMonth.get(m) ?? 0) >= 10) ?? latest?.slice(0, 7) ?? null;
    return { byDay, start };
  }, [rows, payDates]);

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
  const monthName = month.toLocaleDateString(DATE_LOCALE[locale], { month: "long", year: "numeric" });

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
      // A pay date can go on any business day.
      const canDrop = !!drag && isBiz(d);
      if (drag) cls.push(canDrop ? "can-drop" : "no-drop");
      if (drag && over === k) cls.push("is-over");
      cells.push(
        <div
          key={k}
          data-day={k}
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
            const x = rows.find((r) => r.id === drag);
            // Dropped back on its due date: no separate pay date any more.
            setPayDate(drag, x && x.ds.due === k ? null : k);
            setDrag(null);
            setOver(null);
          }}
        >
          <div className="pp-day-h">
            <span className="pp-day-n">
              {d.getDate()}
              {d.getDate() === 1 ? " " + monthShort(d, locale) : ""}
            </span>
            {+d === +TODAY && <span className="pp-tag">{t("Today")}</span>}
          </div>
          {shown.map((x) => {
            const pay = x.decision === "pay";
            // Only an open Pay invoice gets a pay date; released ones are paid, Don't pay ones never are.
            const movable = pay && x.status === "open";
            const due = x.ds.due ? D(x.ds.due) : null;
            const moved = pay && !!payDates[x.id];
            return (
              <Link
                key={x.id}
                href={routes.invoice(x.id)}
                draggable={movable}
                onDragStart={(e) => {
                  if (!movable) return e.preventDefault();
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", x.id);
                  setDrag(x.id);
                }}
                onDragEnd={() => {
                  setDrag(null);
                  setOver(null);
                }}
                className={`pp-chip pp-inv ${pay ? "is-pay" : "is-stop"}${moved ? " is-moved" : ""}${movable ? " is-movable" : ""}${x.status !== "open" ? " is-done" : ""}`}
                title={`${x.vendor} · ${x.number} · ${money(x.total, x.cur)} · ${pay ? t("Pay") : t("Don’t pay")} · ${t(STATUS_LABEL[x.status])}${movable ? ". " + t("Drag to set the pay day.") : ""}`}
              >
                <span className="pp-chip-v">{shortName(x.vendor)}</span>
                <span className="pp-chip-a num">{x.ds.noTotal ? t("No total") : money(x.total, x.cur)}</span>
                <span className="pp-chip-a">
                  {moved && due
                    ? t("Pay · due {date}", { date: `${due.getDate()}${locale === "de" ? "." : ""} ${monthShort(due, locale)}` })
                    : pay
                      ? t("Pay")
                      : t("Don’t pay")}
                  {x.status !== "open" && ` · ${t(STATUS_LABEL[x.status])}`}
                </span>
              </Link>
            );
          })}
          {here.length > PER_DAY && (
            <button type="button" className="pp-more" onClick={() => setOpenDay(open ? null : k)} aria-expanded={open}>
              {open ? t("Show less") : t("+{n} more", { n: here.length - PER_DAY })}
            </button>
          )}
        </div>,
      );
    }
  }

  return (
    <section aria-labelledby="pp-c" className={"pp-card pp-cal" + (drag ? " is-dragging" : "")}>
      <div className="pp-head">
        <div>
          <div className="pp-cal-nav">
            <h2 id="pp-c" className="pp-h">
              {monthName}
            </h2>
            <button type="button" className="pp-btn pp-nav-b" aria-label={t("Previous month")} onClick={() => show(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
              ‹
            </button>
            <button type="button" className="pp-btn pp-nav-b" aria-label={t("Next month")} onClick={() => show(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
              ›
            </button>
            {+month !== +startMonth && (
              <button type="button" className="pp-btn pp-nav-b" onClick={() => show(startMonth)}>
                {t("Back to {month}", { month: startMonth.toLocaleDateString(DATE_LOCALE[locale], { month: "short", year: "numeric" }) })}
              </button>
            )}
          </div>
        </div>
        <div className="pp-cal-tools">
          <span className="pp-legend-i">
            <i className="pp-chip-k pp-inv is-pay" />
            {t("Pay")}
          </span>
          <span className="pp-legend-i">
            <i className="pp-chip-k pp-inv is-stop" />
            {t("Don’t pay")}
          </span>
        </div>
      </div>
      <div className="pp-cal-g" role="grid" aria-label={monthName}>
        {WEEKDAYS[locale].map((w) => (
          <div key={w} className="pp-cal-hd">
            {w}
          </div>
        ))}
        {cells}
      </div>
    </section>
  );
}
