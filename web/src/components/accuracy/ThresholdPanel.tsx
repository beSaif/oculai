"use client";

import { useState } from "react";
import Link from "next/link";
import { CURRENT_THRESHOLD, EVAL_N, THRESHOLDS } from "@/data/accuracy";
import { routes } from "@/lib/routes";

const pct = (n: number, d: number) => ((n / d) * 100).toFixed(1) + "%";
const ROW = "grid grid-cols-[minmax(0,1.3fr)_repeat(4,minmax(0,1fr))] items-center h-8 border-b border-[rgba(23,23,23,0.10)]";

export function ThresholdPanel() {
  const [sel, setSel] = useState(CURRENT_THRESHOLD);
  const r = THRESHOLDS[sel];
  const humanN = EVAL_N - r.auto;
  const dailyN = Math.round((humanN / EVAL_N) * 120);

  return (
    <section
      aria-labelledby="th-h"
      className="min-w-0 flex-[1_1_520px] rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-5 pt-4 pb-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="th-h" className="m-0 text-base font-medium text-ink">
          Confidence threshold
        </h2>
        <Link href={routes.settings} className="lnk text-[13px] font-medium">
          Change in Settings
        </Link>
      </div>
      <p className="mt-1 mb-3.5 text-[13px] text-muted">
        Any field that matters read below the threshold sends the invoice to a person. Higher means safer and more work.
      </p>
      <div
        role="radiogroup"
        aria-label="Confidence threshold"
        className="box-border flex w-fit max-w-full flex-wrap gap-0 rounded-lg border border-line-strong p-[3px]"
      >
        {THRESHOLDS.map((s, i) => {
          const on = i === sel;
          return (
            <button
              key={s.t}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setSel(i)}
              className={`num min-h-9 min-w-14 rounded-lg border-0 px-3.5 text-sm font-medium ${
                on ? "bg-ink text-white hover:bg-[#2a2a2a]" : "bg-transparent text-body hover:bg-hover"
              }`}
            >
              {s.t}
            </button>
          );
        })}
      </div>
      <div aria-live="polite" className="mt-[18px]">
        <div className="num flex flex-wrap gap-x-8 gap-y-3">
          <div>
            <div className="text-[13px] text-muted">Auto-decided</div>
            <div className="text-[32px] leading-10 font-medium text-ink">{pct(r.auto, EVAL_N)}</div>
            <div className="text-xs text-muted">
              {r.auto} of {EVAL_N}
            </div>
          </div>
          <div>
            <div className="text-[13px] text-muted">Sent to a human</div>
            <div className="text-[32px] leading-10 font-medium text-ink">{pct(humanN, EVAL_N)}</div>
            <div className="text-xs text-muted">
              {humanN} of {EVAL_N}
            </div>
          </div>
          <div>
            <div className="text-[13px] text-muted">Errors among auto-decided</div>
            <div className={`text-[32px] leading-10 font-medium ${r.fp > 0 ? "text-stop" : "text-pay"}`}>{pct(r.err, r.auto)}</div>
            <div className="text-xs text-muted">
              {r.err} wrong, {r.fp} of them false pays
            </div>
          </div>
        </div>
        <div aria-hidden="true" className="mt-3.5 flex h-3 bg-review-bg">
          <span
            className="block h-3 bg-ink transition-[width] duration-150 ease-out-soft motion-reduce:transition-none"
            style={{ width: ((r.auto / EVAL_N) * 100).toFixed(1) + "%" }}
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-body">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 bg-ink" />
            Auto-decided
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="box-border h-2.5 w-2.5 border border-dashed border-review bg-review-bg" />
            Sent to a human
          </span>
        </div>
        <p className="num mt-3.5 mb-0 text-[13px] text-body">
          At 120 invoices a day that is about <span className="font-medium text-ink">{dailyN} invoices</span> for a clerk,
          roughly <span className="font-medium text-ink">{dailyN * 2} minutes</span> at 2 minutes each. {r.note}
        </p>
      </div>
      <div className="mt-4 overflow-x-auto">
        <div role="table" aria-label="Precomputed results for each threshold" className="num min-w-[420px] text-[13px]">
          <div role="row" className={`${ROW} font-medium text-muted`}>
            <span role="columnheader" className="px-2">
              Threshold
            </span>
            <span role="columnheader" className="px-2 text-right">
              Auto
            </span>
            <span role="columnheader" className="px-2 text-right">
              Human
            </span>
            <span role="columnheader" className="px-2 text-right">
              Error, auto
            </span>
            <span role="columnheader" className="px-2 text-right">
              False pays
            </span>
          </div>
          {THRESHOLDS.map((s, i) => (
            <div key={s.t} role="row" className={`${ROW} ${i === sel ? "bg-hover" : "bg-transparent"}`}>
              <span role="rowheader" className="px-2 font-medium text-ink">
                {s.t} <span className="font-normal text-muted">{i === CURRENT_THRESHOLD ? "current" : ""}</span>
              </span>
              <span role="cell" className="px-2 text-right">
                {pct(s.auto, EVAL_N)}
              </span>
              <span role="cell" className="px-2 text-right">
                {pct(EVAL_N - s.auto, EVAL_N)}
              </span>
              <span role="cell" className="px-2 text-right">
                {pct(s.err, s.auto)}
              </span>
              <span role="cell" className="px-2 text-right">
                {s.fp}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
