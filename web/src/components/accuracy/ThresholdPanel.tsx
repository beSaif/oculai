"use client";

import { useState } from "react";
import Link from "next/link";
import { CURRENT_OP_POINT, OPERATING_POINTS } from "@/data/accuracy";
import { routes } from "@/lib/routes";

const pct = (n: number, d: number) => (d === 0 ? "0.0%" : ((n / d) * 100).toFixed(1) + "%");
const ROW = "grid grid-cols-[minmax(90px,1.1fr)_minmax(85px,1fr)_76px_74px_92px] items-center min-h-9 py-1.5 border-b border-[rgba(23,23,23,0.10)]";

export function ThresholdPanel() {
  const [sel, setSel] = useState(CURRENT_OP_POINT);
  const r = OPERATING_POINTS[sel];
  const barPct = Math.min(100, Math.max(10, Number(r.score) * 100));

  return (
    <section
      aria-labelledby="th-h"
      className="min-w-0 flex-[1_1_520px] rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-5 pt-4 pb-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="th-h" className="m-0 text-base font-medium text-ink">
          Ablation &amp; deployment tiers
        </h2>
        <Link href={routes.settings} className="lnk text-[13px] font-medium">
          Runtime &amp; DB config
        </Link>
      </div>
      <p className="mt-1 mb-3.5 text-[13px] text-muted">
        Select an operating tier to inspect score, false-pay risk, cost per 1,000 docs, and throughput on one GPU.
      </p>
      <div
        role="radiogroup"
        aria-label="Deployment tier"
        className="box-border flex w-fit max-w-full flex-wrap gap-0 rounded-lg border border-line-strong p-[3px]"
      >
        {OPERATING_POINTS.map((s, i) => {
          const on = i === sel;
          return (
            <button
              key={s.t}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setSel(i)}
              className={`num min-h-9 rounded-lg border-0 px-3 text-sm font-medium ${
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
            <div className="text-[13px] text-muted">Benchmark score</div>
            <div className="mono text-[32px] leading-10 font-medium text-ink">{r.score}</div>
            <div className="text-xs text-muted">{r.scope}</div>
          </div>
          <div>
            <div className="text-[13px] text-muted">Cost / 1,000 docs</div>
            <div className="mono text-[32px] leading-10 font-medium text-ink">{r.cost}</div>
            <div className="text-xs text-muted">{r.speed}</div>
          </div>
          <div>
            <div className="text-[13px] text-muted">Errors / false pays</div>
            <div className={`text-[32px] leading-10 font-medium ${r.fp > 1 ? "text-stop" : "text-pay"}`}>
              {pct(r.err, r.auto)}
            </div>
            <div className="text-xs text-muted">
              {r.auto} invoices · {r.err} wrong, {r.fp} false pays
            </div>
          </div>
        </div>
        <div aria-hidden="true" className="mt-3.5 flex h-3 bg-hover">
          <span
            className="block h-3 bg-ink transition-[width] duration-150 ease-out-soft motion-reduce:transition-none"
            style={{ width: barPct.toFixed(1) + "%" }}
          />
        </div>
        <p className="num mt-3.5 mb-0 text-[13px] text-body">
          <span className="font-medium text-ink">{r.label}:</span> {r.note}
        </p>
      </div>
      <div className="mt-4 overflow-x-auto">
        <div role="table" aria-label="Operating tiers comparison" className="num w-full text-[13px]">
          <div role="row" className={`${ROW} font-medium text-muted`}>
            <span role="columnheader" className="px-2">
              Tier
            </span>
            <span role="columnheader" className="px-2">
              Scope
            </span>
            <span role="columnheader" className="px-2 text-right">
              Score
            </span>
            <span role="columnheader" className="px-2 text-right">
              False pays
            </span>
            <span role="columnheader" className="px-2 text-right">
              Cost / 1k
            </span>
          </div>
          {OPERATING_POINTS.map((s, i) => (
            <div key={s.t} role="row" className={`${ROW} ${i === sel ? "bg-hover" : "bg-transparent"}`}>
              <span role="rowheader" className="px-2 font-medium text-ink">
                {s.t}
              </span>
              <span role="cell" className="px-2 text-muted">
                {s.scope}
              </span>
              <span role="cell" className="mono px-2 text-right font-medium text-ink">
                {s.score}
              </span>
              <span role="cell" className="px-2 text-right">
                {s.fp}
              </span>
              <span role="cell" className="mono whitespace-nowrap px-2 text-right">
                {s.cost}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
