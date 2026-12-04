"use client";

import { useState } from "react";
import { WEEK } from "@/data/overview";

const MAX_DAY = 32;
const H = 140;
const px = (n: number) => Math.round((n / MAX_DAY) * H);

/** "Processed, last 7 days": stacked bars, click a day for its breakdown. */
export function WeekChart() {
  const [sel, setSel] = useState(WEEK.length - 1);
  const days = WEEK.map((d) => ({ ...d, total: d.pay + d.not + d.rev }));
  const weekTotal = days.reduce((s, d) => s + d.total, 0);
  const weekStopped = WEEK.reduce((s, d) => s + d.not + d.rev, 0);
  const selDay = days[sel];

  return (
    <section aria-labelledby="chart-h" className="rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="chart-h" className="m-0 text-base font-medium text-ink">
          Processed, last 7 days
        </h2>
        <span className="num text-[13px] text-muted">
          {weekTotal} invoices · {Math.round((weekStopped / weekTotal) * 100)}% stopped
        </span>
      </div>
      <div className="mt-2.5 mb-2 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-body">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 bg-[#166534]" />
          Pay
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 bg-[#b42318]" />
          Don&apos;t pay
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 bg-[#c2410c]" />
          Needs review
        </span>
      </div>
      <div
        role="group"
        aria-label="Invoices per day, select a day for details"
        className="grid grid-cols-7 gap-1 border-b border-[#d4d4d4]"
      >
        {days.map((d, i) => {
          const on = i === sel;
          return (
            <button
              key={d.label}
              type="button"
              onClick={() => setSel(i)}
              aria-pressed={on}
              aria-label={`${d.long}: ${d.total} invoices, ${d.pay} pay, ${d.not} don't pay, ${d.rev} needs review`}
              className={`flex flex-col items-center justify-end rounded-none border-0 p-0 [font:inherit] text-inherit hover:bg-page ${on ? "bg-hover" : "bg-transparent"}`}
              style={{ height: H + 28 }}
            >
              <span className="num mb-1 text-xs text-muted">{d.total}</span>
              <span className="flex w-3/5 max-w-[28px] flex-col">
                <span
                  className="block bg-[#c2410c]"
                  style={{ height: px(d.rev), borderBottom: d.rev ? "1px solid #FFFFFF" : undefined }}
                />
                <span
                  className="block bg-[#b42318]"
                  style={{ height: px(d.not), borderBottom: d.not ? "1px solid #FFFFFF" : undefined }}
                />
                <span className="block bg-[#166534]" style={{ height: px(d.pay) }} />
              </span>
            </button>
          );
        })}
      </div>
      <div aria-hidden="true" className="mt-1.5 grid grid-cols-7 gap-1">
        {days.map((d, i) => (
          <span key={d.label} className={`text-center text-xs ${i === sel ? "font-medium text-ink" : "text-muted"}`}>
            {d.label}
          </span>
        ))}
      </div>
      <p role="status" className="num m-0 mt-3 border-t border-[rgba(23,23,23,0.10)] pt-2.5 text-[13px] text-body">
        <span className="font-medium text-ink">{selDay.long}</span> · {selDay.total} read · {selDay.pay} pay ·{" "}
        {selDay.not} don&apos;t pay · {selDay.rev} review
      </p>
    </section>
  );
}
