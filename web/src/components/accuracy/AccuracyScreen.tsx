"use client";

import { useSearchParams } from "next/navigation";
import { AccuracyLoading } from "./AccuracyLoading";
import { AccuracyResults } from "./AccuracyResults";

export function AccuracyScreen() {
  const view = useSearchParams().get("view") === "loading" ? "loading" : "normal";

  return (
    <main className="mx-auto box-border flex max-w-[1520px] flex-col gap-6 px-8 pt-6 pb-24 max-[960px]:p-4 max-[960px]:pb-24">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-[1_1_560px]">
          <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-pay/30 bg-pay-bg px-2.5 py-0.5 text-xs font-medium text-pay">
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M8 12.5l3 3 5-6" />
              </svg>
              Verified evaluation
            </span>
            <span className="text-[13px] text-muted">
              Apertus-8B-Artificialy + ElsinoreDB · 1 × RTX PRO 6000 (19.05 GB VRAM)
            </span>
          </div>
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">How good is the machine?</h1>
          <p className="mt-1.5 mb-0 max-w-[840px] text-[15px] leading-6 text-body">
            Evaluated on <span className="num font-medium text-ink">400 supplier invoices</span> (DE 130, FR 65, IT 93, EN 112;
            42 digital PDFs, 358 scans &amp; phone photos), strict <span className="num font-medium text-ink">200 unseen-vendor</span> holdout (
            <span className="num font-medium text-ink">0.9873</span>), and{" "}
            <span className="num font-medium text-ink">3,471 docs/hr</span> throughput on a single GPU.
          </p>
        </div>
        <div className="min-w-[270px] rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-4 py-3">
          <div className="text-[13px] text-muted">Kaggle Public Leaderboard</div>
          <div className="mono mt-0.5 text-xl font-medium text-ink">1.00000</div>
          <div className="text-xs text-muted">Single model: 0.9985 · Base 8B: 0.5513</div>
        </div>
      </div>

      {view === "loading" ? <AccuracyLoading /> : <AccuracyResults />}
    </main>
  );
}
