"use client";

import { SOURCES } from "@/lib/dataset";
import { datasetActions, useDataset } from "@/lib/dataset-store";
import { TR } from "./ui";

/**
 * Which invoices the app shows. Applies at once and is remembered in this browser;
 * it is a demo switch, not part of the saved settings below.
 */
export function DataSourceCard() {
  const { source } = useDataset();
  return (
    <section aria-labelledby="src-h" className="mb-6 rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-6 py-5 max-[720px]:p-4">
      <h2 id="src-h" className="m-0 text-lg leading-[26px] font-medium text-ink">
        Data set
      </h2>
      <p className="mt-0.5 mb-4 text-muted">Which invoices the inbox and the invoice pages show. Applies at once, on this browser only.</p>
      <div role="radiogroup" aria-labelledby="src-h" className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))]">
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
                <span className="text-[15px] font-medium text-ink">{s.label}</span>
                <span className="num text-[13px] text-muted">{s.n} invoices</span>
              </span>
              <span className="text-[13px] leading-5 text-body">{s.note}</span>
              {on && <span className="mt-auto pt-1 text-xs font-medium text-ink">Showing now</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
