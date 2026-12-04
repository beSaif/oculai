"use client";

import { useState } from "react";
import type { Period } from "./model";

const H = 140;

/** Invoices by the quarter they were issued in: stacked Pay / Don't pay, click a bar for its numbers. */
export function QuarterChart({ periods, undated }: { periods: Period[]; undated: number }) {
  const [picked, setPicked] = useState<number | null>(null);
  if (!periods.length) return null;
  const sel = picked != null && picked < periods.length ? picked : periods.length - 1;
  const bars = periods.map((p) => ({ ...p, total: p.pay + p.not }));
  const max = Math.max(...bars.map((b) => b.total));
  const px = (n: number) => Math.round((n / max) * H);
  const sum = bars.reduce((s, b) => s + b.total, 0);
  const stopped = bars.reduce((s, b) => s + b.not, 0);
  const selBar = bars[sel];
  const cols = { gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` };

  return (
    <section aria-labelledby="chart-h" className="rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="chart-h" className="m-0 text-base font-medium text-ink">
          Invoices by quarter issued
        </h2>
        <span className="num text-[13px] text-muted">
          {sum} invoices · {Math.round((stopped / sum) * 100)}% don&apos;t pay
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
      </div>
      <div
        role="group"
        aria-label="Invoices per quarter, select a quarter for details"
        className="grid gap-1 border-b border-[#d4d4d4]"
        style={cols}
      >
        {bars.map((d, i) => {
          const on = i === sel;
          return (
            <button
              key={d.key}
              type="button"
              onClick={() => setPicked(i)}
              aria-pressed={on}
              aria-label={`${d.long}: ${d.total} invoices, ${d.pay} pay, ${d.not} don't pay`}
              className={`flex flex-col items-center justify-end rounded-none border-0 p-0 [font:inherit] text-inherit hover:bg-page ${on ? "bg-hover" : "bg-transparent"}`}
              style={{ height: H + 28 }}
            >
              <span className="num mb-1 text-xs text-muted">{d.total}</span>
              <span className="flex w-3/5 max-w-[28px] flex-col">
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
      <div aria-hidden="true" className="mt-1.5 grid gap-1" style={cols}>
        {bars.map((d, i) => (
          <span
            key={d.key}
            className={`overflow-hidden text-center text-[11px] whitespace-nowrap ${i === sel ? "font-medium text-ink" : "text-muted"}`}
          >
            {d.label}
          </span>
        ))}
      </div>
      <p role="status" className="num m-0 mt-3 border-t border-[rgba(23,23,23,0.10)] pt-2.5 text-[13px] text-body">
        <span className="font-medium text-ink">{selBar.long}</span> · {selBar.total} issued · {selBar.pay} pay ·{" "}
        {selBar.not} don&apos;t pay
        {undated > 0 && <span className="text-muted"> · {undated} without an invoice date not shown</span>}
      </p>
    </section>
  );
}
