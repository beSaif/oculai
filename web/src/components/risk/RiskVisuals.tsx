"use client";

import { say, vendorName, type DocRisks, type DocRow, type RiskBand } from "@/lib/dataset";
import { useT } from "@/lib/i18n";

export function riskColor(band: RiskBand): string {
  if (band === "High") return "text-[#b42318]";
  if (band === "Medium") return "text-[#9a3412]";
  return "text-[#166534]";
}

export function riskPillClasses(band: RiskBand): string {
  if (band === "High") return "border-[#f5c2c0] bg-[#fef2f2] text-[#b42318]";
  if (band === "Medium") return "border-[#fed7aa] bg-[#fff7ed] text-[#9a3412]";
  return "border-[#bbf7d0] bg-[#f0fdf4] text-[#166534]";
}

/**
 * Diverging risk meter with a centre tick: model uncertainty (purple) grows left,
 * payment exposure (blue) grows right.
 */
export function DivergingRiskBar({
  model,
  payment,
  compact = false,
}: {
  model: number;
  payment: number;
  compact?: boolean;
}) {
  const leftPct = Math.max(0, Math.min(100, model));
  const rightPct = Math.max(0, Math.min(100, payment));
  return (
    <div
      aria-hidden="true"
      className={`relative grid grid-cols-2 overflow-hidden rounded-full bg-[rgba(23,23,23,0.08)] ${compact ? "h-[7px] w-[62px]" : "h-[9px] w-full"}`}
    >
      <div className="relative flex justify-end">
        <span
          className="block h-full rounded-l-full bg-[#7c3aed] transition-[width] duration-200"
          style={{ width: `${leftPct}%` }}
        />
      </div>
      <div className="relative flex justify-start">
        <span
          className="block h-full rounded-r-full bg-[#0369a1] transition-[width] duration-200"
          style={{ width: `${rightPct}%` }}
        />
      </div>
      <span className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-[rgba(23,23,23,0.35)]" />
    </div>
  );
}

export function RiskBreakdownPopover({ row }: { row: DocRow }) {
  const t = useT();
  const r: DocRisks = row.risks;
  const modelLine = [
    r.mOcr >= r.mLlm ? say(r.notes.ocr, t) : say(r.notes.llm, t),
    r.mLlm >= 20 && r.mOcr >= 20 ? say(r.notes.llm, t) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      role="tooltip"
      className="pointer-events-none w-[290px] rounded-xl border border-line-strong bg-white p-3 text-left shadow-[0_12px_30px_rgba(23,23,23,0.14)]"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className={`num text-[14px] font-semibold ${riskColor(r.band)}`}>
          {t("Risk {score} · {band}", { score: r.score, band: t(r.band) })}
        </span>
        <span className="truncate text-[11px] text-muted">
          {vendorName(t, row.vendor)} · {row.number}
        </span>
      </div>

      {r.failedCheck && (
        <div className="mt-1.5 text-[11px] leading-4 font-medium text-[#b42318]">{t("High because a check failed: {check}", { check: t(r.failedCheck) })}</div>
      )}

      <div className="mt-2.5 border-t border-line pt-2">
        <div className="flex items-baseline justify-between gap-2 text-[12px]">
          <span className="flex items-center gap-1.5 font-medium text-[#6d28d9]">
            <span className="inline-block size-2 rounded-[2px] bg-[#7c3aed]" />
            {t("Model {n}", { n: r.model })}
          </span>
          <span className="num text-[11px] text-muted">
            OCR {r.mOcr} · LLM {r.mLlm}
          </span>
        </div>
        <div className="mt-0.5 text-[11px] leading-4 text-body">{modelLine}</div>
      </div>

      <div className="mt-2 border-t border-line pt-2">
        <div className="flex items-baseline justify-between gap-2 text-[12px]">
          <span className="flex items-center gap-1.5 font-medium text-[#0369a1]">
            <span className="inline-block size-2 rounded-[2px] bg-[#0369a1]" />
            {t("Payment {n}", { n: r.payment })}
          </span>
          <span className="num text-[11px] text-muted">
            {t("due {n}", { n: r.pDue })} · {t("size {n}", { n: r.pSize })}
          </span>
        </div>
        <div className="mt-0.5 text-[11px] leading-4 text-body">
          {say(r.notes.due, t)} · {say(r.notes.size, t)}
        </div>
      </div>
    </div>
  );
}

export function RiskLegend() {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-1 pt-2.5 text-[11px] leading-4 text-muted">
      <div className="flex flex-wrap items-center gap-4">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-[2px] bg-[#7c3aed]" />
          <span>{t("Model uncertainty · grows left")}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-[2px] bg-[#0369a1]" />
          <span>{t("Payment exposure · grows right")}</span>
        </span>
      </div>
      <div className="num">
        {t("Score:")} <span className="font-medium text-[#b42318]">70+ {t("High")}</span> ·{" "}
        <span className="font-medium text-[#9a3412]">40–69 {t("Medium")}</span> ·{" "}
        <span className="font-medium text-[#166534]">0–39 {t("Low")}</span>
      </div>
    </div>
  );
}
