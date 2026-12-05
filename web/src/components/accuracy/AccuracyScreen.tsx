"use client";

import { useSearchParams } from "next/navigation";
import { useT } from "@/lib/i18n";
import { AccuracyLoading } from "./AccuracyLoading";
import { AccuracyResults, rich } from "./AccuracyResults";

export function AccuracyScreen() {
  const t = useT();
  const view = useSearchParams().get("view") === "loading" ? "loading" : "normal";

  return (
    <main className="mx-auto box-border flex max-w-[1520px] flex-col gap-6 px-8 pt-6 pb-12 max-[960px]:p-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-[1_1_560px]">
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">{t("How good is the machine?")}</h1>
          <p className="mt-1.5 mb-0 max-w-[820px] text-[15px] leading-6 text-body">
            {rich(
              t(
                "Measured on the {count}, where the right answer is known. 82 of them were kept out of fine-tuning; their numbers are the honest estimate for new invoices.",
              ),
              { count: <span className="num font-medium text-ink">{t("400 train invoices")}</span> },
            )}
          </p>
        </div>
        <div className="min-w-[240px] rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-4 py-3">
          <div className="text-[13px] text-muted">{t("Kaggle leaderboard score")}</div>
          <div className="mono mt-0.5 text-xl font-medium text-ink">0.94864</div>
          <div className="text-xs text-muted">{t("Public leaderboard, 200 test invoices")}</div>
        </div>
      </div>

      {view === "loading" ? <AccuracyLoading /> : <AccuracyResults />}
    </main>
  );
}
