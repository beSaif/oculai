"use client";

import { useState } from "react";
import { say, type DocRisks } from "@/lib/dataset";
import { useT } from "@/lib/i18n";
import { DivergingRiskBar, riskColor } from "./RiskVisuals";

export function DetailRiskCard({ risks }: { risks: DocRisks }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [showMath, setShowMath] = useState(false);

  return (
    <section
      aria-label={t("Invoice risk score")}
      className="mb-3 rounded-xl border border-line bg-white shadow-[0_1px_2px_rgba(23,23,23,0.04)]"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 border-0 bg-transparent px-3.5 py-2.5 text-left hover:bg-page/60"
      >
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-ink">{t("Risk")}</div>
          <div className="truncate text-[11px] text-muted">{t("How much attention this invoice needs")}</div>
        </div>
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span className={`num text-[18px] leading-none font-bold ${riskColor(risks.band)}`}>{risks.score}</span>
          <span className={`text-[12px] font-semibold ${riskColor(risks.band)}`}>{t(risks.band)}</span>
          <span className="text-[11px] text-muted">{open ? "▴" : "▾"}</span>
        </div>
      </button>

      {open && (
        <div className="border-t border-line px-3.5 pt-2.5 pb-3">
          <DivergingRiskBar model={risks.model} payment={risks.payment} />
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium">
            <span className="num text-[#6d28d9]">← {t("Model {n}", { n: risks.model })}</span>
            <span className="num text-[#0369a1]">{t("Payment {n}", { n: risks.payment })} →</span>
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2 @min-[360px]:grid-cols-2">
            <div className="rounded-lg border border-line bg-page/60 p-2.5">
              <div className="num text-[10px] font-semibold tracking-wide text-[#6d28d9] uppercase">
                {t("Model")} · {risks.model}
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2 text-[12px]">
                <span className="text-body">{t("OCR extraction")}</span>
                <span className="num font-semibold text-[#6d28d9]">{risks.mOcr}</span>
              </div>
              <div className="text-[11px] leading-4 text-muted">{say(risks.notes.ocr, t)}</div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2 text-[12px]">
                <span className="text-body">{t("LLM reasoning")}</span>
                <span className="num font-semibold text-[#6d28d9]">{risks.mLlm}</span>
              </div>
              <div className="text-[11px] leading-4 text-muted">{say(risks.notes.llm, t)}</div>
            </div>

            <div className="rounded-lg border border-line bg-page/60 p-2.5">
              <div className="num text-[10px] font-semibold tracking-wide text-[#0369a1] uppercase">
                {t("Payment")} · {risks.payment}
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2 text-[12px]">
                <span className="text-body">{t("Due urgency")}</span>
                <span className="num font-semibold text-[#0369a1]">{risks.pDue}</span>
              </div>
              <div className="text-[11px] leading-4 text-muted">{say(risks.notes.due, t)}</div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2 text-[12px]">
                <span className="text-body">{t("Amount size")}</span>
                <span className="num font-semibold text-[#0369a1]">{risks.pSize}</span>
              </div>
              <div className="text-[11px] leading-4 text-muted">{say(risks.notes.size, t)}</div>
            </div>
          </div>

          {risks.notes.action && (
            <div className="mt-2.5 rounded-lg border border-[#fecaca] bg-[#fef2f2]/80 px-2.5 py-2 text-[11.5px] leading-4 text-[#991b1b]">
              {say(risks.notes.action, t)}
            </div>
          )}

          <div className="mt-2">
            <button
              type="button"
              aria-expanded={showMath}
              onClick={() => setShowMath((m) => !m)}
              className="border-0 bg-transparent p-0 text-[11px] font-medium text-muted hover:text-ink"
            >
              {showMath ? `▾ ${t("Hide formula")}` : `▸ ${t("How it’s calculated")}`}
            </button>
            {showMath && (
              <pre className="mt-1.5 overflow-x-auto rounded-lg border border-line bg-page p-2 font-mono text-[10.5px] leading-4 text-body">
                {`M = 1 − (1 − ${(risks.mOcr / 100).toFixed(2)})(1 − ${(risks.mLlm / 100).toFixed(2)}) = ${risks.model}\nP = 0.55 × ${(risks.pDue / 100).toFixed(2)} + 0.45 × ${(risks.pSize / 100).toFixed(2)} = ${risks.payment}\nR = max(0.5·M + 0.5·P, 0.85·P, 0.82·M) = ${risks.raw}${risks.failedCheck ? `\n${t("Failed check")} → 70 + 0.3 × ${risks.raw} = ${risks.score}` : ""}`}
              </pre>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
