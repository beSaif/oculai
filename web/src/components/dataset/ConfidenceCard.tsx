"use client";

import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { confidenceOf, CUT, inferReasons, makeRule, pct, REASON_LABEL, ruleScope, signedPct } from "@/lib/confidence";
import type { DocView } from "@/lib/dataset";
import { datasetActions, useDataset } from "@/lib/dataset-store";

const W = 200;
const CX = 100;
const CY = 96;
const R = 78;
const at = (v: number, r = R) => ({ x: CX - r * Math.cos(Math.PI * v), y: CY - r * Math.sin(Math.PI * v) });
const arc = (a: number, b: number) => {
  const p = at(Math.min(a, b));
  const q = at(Math.max(a, b));
  return `M${p.x} ${p.y} A${R} ${R} 0 0 1 ${q.x} ${q.y}`;
};
const RED = "#b42318";
const GREEN = "#166534";
const clamp = (v: number) => Math.max(0.01, Math.min(0.99, v));

/**
 * One dial from Don't pay (left) to Pay (right), split at the top. The handle sits at the chance of paying;
 * the number is the confidence in the answer. Drag the handle (or use the arrow keys) across the top to change the answer.
 */
export function ConfidenceGauge({ v }: { v: DocView }) {
  const S = useDataset();
  const svg = useRef<SVGSVGElement>(null);
  const c = confidenceOf(v, S.conf, S.rules);
  const color = c.decision === "pay" ? GREEN : RED;
  const t1 = at(CUT, R - 12);
  const t2 = at(CUT, R + 12);
  const end = at(c.pay);
  const ghost = at(c.model);

  const set = (x: number) => {
    const pay = clamp(Math.round(x * 100) / 100);
    const reason = inferReasons(v, c.deductions, pay < c.model)[0].key;
    datasetActions.setConf(v.rec.id, pay, makeRule(v, pay - c.model, reason, c.deductions));
  };
  const fromPointer = (e: PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W - CX;
    const y = CY - ((e.clientY - r.top) / r.width) * W;
    set(y <= 0 ? (x < 0 ? 0 : 1) : 1 - Math.atan2(y, x) / Math.PI);
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 0.01 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -0.01 : 0;
    if (!step) return;
    e.preventDefault();
    set(c.pay + step);
  };

  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${W} 124`}
      className="block w-[180px] flex-none cursor-grab touch-none select-none active:cursor-grabbing"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        fromPointer(e);
      }}
      onPointerMove={(e) => e.buttons === 1 && fromPointer(e)}
    >
      <path d={arc(0, CUT)} fill="none" stroke="#fef3f2" strokeWidth="14" strokeLinecap="round" />
      <path d={arc(CUT, 1)} fill="none" stroke="#f0fdf4" strokeWidth="14" strokeLinecap="round" />
      <path d={arc(CUT, c.pay)} fill="none" stroke={color} strokeWidth="14" strokeLinecap="round" />
      {(c.mine != null || c.learned) && <circle cx={ghost.x} cy={ghost.y} r="3" fill="#737373" />}
      <line x1={t1.x} y1={t1.y} x2={t2.x} y2={t2.y} stroke="#171717" strokeWidth="2" strokeLinecap="round" />
      <circle
        cx={end.x}
        cy={end.y}
        r="9"
        fill="white"
        stroke={color}
        strokeWidth="3"
        tabIndex={0}
        role="slider"
        aria-label="Chance of paying"
        aria-valuemin={1}
        aria-valuemax={99}
        aria-valuenow={Math.round(c.pay * 100)}
        aria-valuetext={`${c.decision === "pay" ? "Pay" : "Don't pay"}, ${pct(c.conf)} sure`}
        onKeyDown={onKey}
        className="outline-none focus-visible:stroke-[5]"
      />
      <text x={CX} y={CY - 6} textAnchor="middle" fontSize="28" fontWeight="600" fill="#171717" style={{ fontVariantNumeric: "tabular-nums" }}>
        {pct(c.conf)}
      </text>
      <text x={CX} y={CY + 12} textAnchor="middle" fontSize="10.5" fill="#737373">
        confidence
      </text>
      <text x={CX - R} y={CY + 26} textAnchor="middle" fontSize="10" fill={RED}>
        Don’t pay
      </text>
      <text x={CX + R} y={CY + 26} textAnchor="middle" fontSize="10" fill={GREEN}>
        Pay
      </text>
    </svg>
  );
}

const CHIP = "inline-flex min-h-7 items-center rounded-full border px-2.5 text-[12px] font-medium";

/**
 * Under the gauge: after a person changed the score, why (inferred, and changeable) and what it will apply to;
 * on other invoices, which earlier change was applied.
 */
export function ConfidenceNote({ v }: { v: DocView }) {
  const S = useDataset();
  const c = confidenceOf(v, S.conf, S.rules);
  const id = v.rec.id;
  const rule = S.rules[id];

  if (c.mine != null && rule) {
    const options = inferReasons(v, c.deductions, rule.delta < 0);
    return (
      <div className="mt-3 rounded-lg bg-page px-3 py-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[12px] font-medium text-ink">
            Why {rule.delta < 0 ? "toward Don’t pay" : "toward Pay"}? <span className="font-normal text-muted">({signedPct(rule.delta)})</span>
          </span>
          <button
            onClick={() => datasetActions.setConf(id, null, null)}
            className="min-h-6 border-0 bg-transparent p-0 text-[12px] font-medium text-muted underline underline-offset-[3px] hover:text-ink"
          >
            Reset
          </button>
        </div>
        <div role="radiogroup" aria-label="Reason" className="mt-1.5 flex flex-wrap gap-1.5">
          {options.map((o) => {
            const on = rule.reason === o.key;
            return (
              <button
                key={o.key}
                role="radio"
                aria-checked={on}
                title={o.why || undefined}
                onClick={() => datasetActions.setReason(id, o.key)}
                className={`${CHIP} ${on ? "border-ink bg-ink text-white" : "border-line-strong bg-white text-body hover:bg-hover"}`}
              >
                {REASON_LABEL[o.key]}
                {o.why && <span className={`ml-1 ${on ? "text-[#d4d4d4]" : "text-muted"}`}>· {o.why}</span>}
              </button>
            );
          })}
        </div>
        <div className="mt-1.5 text-[12px] leading-4 text-muted">Applies to new invoices: {ruleScope(rule)}</div>
      </div>
    );
  }

  if (c.learned) {
    const [first, ...more] = c.learned.rules;
    return (
      <div className="mt-3 rounded-lg bg-page px-3 py-2.5 text-[12px] leading-4 text-body">
        <span className="font-medium text-ink">{signedPct(c.learned.delta)} toward {c.learned.delta < 0 ? "Don’t pay" : "Pay"}</span> · {ruleScope(first)}, from {first.srcLabel}
        {more.length > 0 && ` and ${more.length} more`}
      </div>
    );
  }
  return null;
}
