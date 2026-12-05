"use client";

import { SOURCES } from "@/lib/dataset";
import { datasetActions, useDataset } from "@/lib/dataset-store";
import { useT } from "@/lib/i18n";
import { TR } from "./ui";

/**
 * Which invoices the app shows. Applies at once and is remembered in this browser;
 * it is a demo switch, not part of the saved settings.
 */
export function DataSetSection() {
  const { source } = useDataset();
  const t = useT();
  return (
    <div className="px-6 py-5 max-[720px]:p-4">
      <div role="radiogroup" aria-labelledby="sec-title" className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))]">
        {SOURCES.map((s) => {
          const on = s.key === source;
          return (
            <button
              key={s.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => datasetActions.setSource(s.key)}
              className={`${TR} box-border flex min-h-[92px] flex-col items-start gap-1 rounded-lg border bg-white p-4 text-left hover:bg-hover ${
                on ? "border-ink shadow-[inset_0_0_0_1px_#171717]" : "border-line-strong"
              }`}
            >
              <span className="flex w-full items-baseline justify-between gap-2">
                <span className="text-[15px] font-medium text-ink">{t(s.label)}</span>
                <span className="num text-[13px] text-muted">{s.n === 1 ? t("1 invoice") : t("{n} invoices", { n: s.n })}</span>
              </span>
              <span className="text-[13px] leading-5 text-body">{t(s.note)}</span>
              {on && <span className="mt-auto pt-1 text-xs font-medium text-ink">{t("Showing now")}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
