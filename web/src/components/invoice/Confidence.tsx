"use client";

import { fmt } from "@/lib/format";
import { riskBand, riskInk, type Risk } from "./engine";
import { actions, type DetailState } from "./store";

/* ---------- speedometer ---------- */

const CX = 100;
const CY = 100;
const R = 80;

/** Point on the arc for a score 0..100 (0 = left end, 100 = right end, over the top). */
function pt(s: number, r = R): [number, number] {
  const a = Math.PI * (1 - s / 100);
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)];
}
function arc(s1: number, s2: number, r = R): string {
  const [x1, y1] = pt(s1, r);
  const [x2, y2] = pt(s2, r);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/** Zones: below 75 low, 75–89 medium, 90+ high. */
const ZONES: [number, number, string][] = [
  [0, 75, "#fecdca"],
  [75, 90, "#fde68a"],
  [90, 100, "#bbf7d0"],
];

/** Decision confidence as a car speedometer: an upside-down U with a needle. */
export function Gauge({ score }: { score: number }) {
  const band = riskBand(score);
  const deg = -90 + (score / 100) * 180;
  return (
    <svg viewBox="0 0 200 126" className="block h-auto w-full max-w-[220px]" role="img" aria-label={`Confidence ${score} out of 100, ${band.label}`}>
      {ZONES.map(([a, b, col]) => (
        <path key={a} d={arc(a + 0.6, b - 0.6)} fill="none" stroke={col} strokeWidth={14} />
      ))}
      <path d={arc(0.6, Math.max(0.7, score - 0.6))} fill="none" stroke={band.ink} strokeWidth={4} strokeLinecap="round" />
      {[0, 25, 50, 75, 100].map((s) => {
        const [x1, y1] = pt(s, R - 11);
        const [x2, y2] = pt(s, R - 17);
        return <line key={s} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#a3a3a3" strokeWidth={1.25} />;
      })}
      <text x={CX - R} y={CY + 16} textAnchor="middle" fontSize={9} fill="#737373">
        0
      </text>
      <text x={CX} y={CY - R + 30} textAnchor="middle" fontSize={9} fill="#737373">
        50
      </text>
      <text x={CX + R} y={CY + 16} textAnchor="middle" fontSize={9} fill="#737373">
        100
      </text>
      <g
        style={{ transform: `rotate(${deg}deg)`, transformOrigin: `${CX}px ${CY}px`, transformBox: "view-box" }}
        className="transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
      >
        <path d={`M ${CX - 3} ${CY} L ${CX} ${CY - R + 8} L ${CX + 3} ${CY} Z`} fill="#171717" />
      </g>
      <circle cx={CX} cy={CY} r={6} fill="#171717" />
      <circle cx={CX} cy={CY} r={2} fill="#fff" />
      <text x={CX} y={CY + 22} textAnchor="middle" fontSize={11} fontWeight={500} fill={band.ink}>
        {band.label} confidence
      </text>
    </svg>
  );
}

/* ---------- R1 / R2 / R3 ---------- */

function Bar({ code, name, value, note }: { code: string; name: string; value: number; note: string }) {
  const ink = riskInk(value);
  return (
    <div className="grid grid-cols-[28px_62px_minmax(0,1fr)_28px] items-center gap-2">
      <span className="font-mono text-[11px] font-semibold text-muted">{code}</span>
      <span className="text-[12px] text-body">{name}</span>
      <span className="relative h-1.5 overflow-hidden rounded-full bg-hover" title={note}>
        <span
          className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{ width: `${Math.max(2, value)}%`, background: ink }}
        />
      </span>
      <span className="num text-right text-[12px] font-medium" style={{ color: ink }}>
        {value}
      </span>
      <span className="col-start-2 col-end-5 -mt-1 text-[11px] leading-4 text-subtle">{note}</span>
    </div>
  );
}

export function RiskBreakdown({ risk, cur }: { risk: Risk; cur: string }) {
  const w = risk.weakest;
  return (
    <div className="flex w-full flex-col gap-2.5">
      <Bar code="R1" name="Model" value={risk.model} note="Text mapped to the wrong field, vs the deterministic parsers" />
      <Bar
        code="R2"
        name="OCR"
        value={risk.ocr}
        note={w ? `Weakest read: ${w.label} at ${w.c.toFixed(2)}` : "Every field checked by a person"}
      />
      <Bar
        code="R3"
        name="Loss"
        value={risk.loss}
        note={risk.exposureChf ? `CHF ${fmt(risk.exposureChf)} at stake if the call is wrong${cur === "EUR" ? " (from EUR)" : ""}` : "No money leaves: credit note"}
      />
      <p className="m-0 border-t border-[rgba(23,23,23,0.06)] pt-2 text-[11px] leading-4 text-subtle">
        Score = 100 − max(R1, R2) × (0.75 + 0.5 × R3 / 100). The more money at stake, the more a reading doubt costs.
      </p>
    </div>
  );
}

/** The confidence block of the decision card: gauge or the three risks, toggled. */
export function ConfidenceBlock({ risk, cur, mode }: { risk: Risk; cur: string; mode: DetailState["gauge"] }) {
  const seg = (on: boolean) =>
    `min-h-7 rounded-md border-0 px-2.5 text-[12px] font-medium ${on ? "bg-ink text-white" : "bg-transparent text-body hover:bg-hover"}`;
  return (
    <div className="rounded-lg border border-[rgba(23,23,23,0.08)] bg-page px-4 pt-3 pb-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2 whitespace-nowrap">
          <span className="text-[12px] font-medium text-muted">Confidence</span>
          <span className="num text-[20px] leading-6 font-semibold" style={{ color: riskBand(risk.score).ink }}>
            {risk.score}
          </span>
          <span className="text-[12px] text-subtle">/ 100</span>
        </div>
        <div role="group" aria-label="Show confidence as" className="flex gap-0.5 rounded-lg border border-line-strong bg-white p-0.5">
          <button aria-pressed={mode === "meter"} onClick={() => actions.setGauge("meter")} className={seg(mode === "meter")}>
            Gauge
          </button>
          <button aria-pressed={mode === "risks"} onClick={() => actions.setGauge("risks")} className={`${seg(mode === "risks")} font-mono`}>
            R1·R2·R3
          </button>
        </div>
      </div>
      <div className="mt-2 flex justify-center">{mode === "meter" ? <Gauge score={risk.score} /> : <RiskBreakdown risk={risk} cur={cur} />}</div>
    </div>
  );
}
