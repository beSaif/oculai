"use client";

import { useSearchParams } from "next/navigation";
import { AccuracyLoading } from "./AccuracyLoading";
import { AccuracyResults } from "./AccuracyResults";

export function AccuracyScreen() {
  const view = useSearchParams().get("view") === "loading" ? "loading" : "normal";

  return (
    <main className="mx-auto box-border flex max-w-[1520px] flex-col gap-6 px-8 pt-6 pb-12 max-[960px]:p-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-[1_1_560px]">
          <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-review bg-review-bg px-2.5 py-0.5 text-xs font-medium text-review">
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v6M12 16.5v.5" />
              </svg>
              Mock evaluation data
            </span>
            <span className="text-[13px] text-muted">Run 4 Dec 2026, 07:10 · threshold 0.85 · model set v0.3</span>
          </div>
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">How good is the machine?</h1>
          <p className="mt-1.5 mb-0 max-w-[820px] text-[15px] leading-6 text-body">
            Scored on a labelled set of <span className="num font-medium text-ink">400 supplier invoices</span> the models
            never saw in tuning: DE 160, FR 100, IT 70, EN 70; 220 PDFs, 110 scans, 70 phone photos. Two AP clerks labelled
            each one, the AP lead settled the 9 disagreements.
          </p>
        </div>
        <div className="min-w-[240px] rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-4 py-3">
          <div className="text-[13px] text-muted">Kaggle leaderboard score</div>
          <div className="mono mt-0.5 text-xl font-medium text-ink">[YOUR SCORE]</div>
          <div className="text-xs text-muted">Public leaderboard, Artificialy challenge</div>
        </div>
      </div>

      {view === "loading" ? <AccuracyLoading /> : <AccuracyResults />}
    </main>
  );
}
