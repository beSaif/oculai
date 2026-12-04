"use client";

import type { Ctx } from "./derive";
import { challengeJson } from "./logic";
import { actions } from "./store";
import { BS } from "./ui";

const MONO_FIELDS = ["iban", "invoice_number", "vat_id", "po_number"];

export function FieldsPanel({ c }: { c: Ctx }) {
  const { S, fields, isLoading } = c;
  const isJson = S.tab === "json";
  const nLow = fields.filter((f) => f.c < 0.85 && !f.human).length;
  const note = isLoading
    ? "Waiting for OCR"
    : nLow
      ? `${nLow} below 0.85, compare with the paper`
      : "11 fields · all at 0.85 or above";
  const json = challengeJson(c.inv, fields, c.checks, c.conf);
  const tab = (on: boolean) =>
    `min-h-8 rounded-lg border-0 px-3.5 text-[13px] font-medium ${on ? "bg-ink text-white" : "bg-transparent text-body"}`;

  return (
    <div className="min-w-0">
      <section aria-labelledby="fld-h" className="rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-5 py-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="fld-h" className="m-0 text-[15px] leading-6 font-medium text-ink">
              Extracted fields
            </h2>
            <div className={`text-[12px] leading-4 ${nLow && !isLoading ? "text-[#9a3412]" : "text-muted"}`}>{note}</div>
          </div>
          <div role="tablist" aria-label="Show extracted data as" className="flex gap-0.5 rounded-lg border border-line-strong p-0.5">
            <button role="tab" onClick={() => actions.setTab("fields")} aria-selected={!isJson} className={tab(!isJson)}>
              Fields
            </button>
            <button role="tab" onClick={() => actions.setTab("json")} aria-selected={isJson} className={tab(isJson)}>
              JSON
            </button>
          </div>
        </div>

        {!isJson && (
          <div role="tabpanel" aria-label="Fields">
            {isLoading && <p className="my-2 text-[13px] text-muted">Fields appear when reading finishes.</p>}
            {!isLoading &&
              fields.map((f) => {
                const low = f.c < 0.85 && !f.human;
                const fail = f.k === c.ff;
                const on = S.hl === f.k;
                const mono = MONO_FIELDS.includes(f.k);
                return (
                  <button
                    key={f.k}
                    onClick={() => actions.toggleHl(f.k)}
                    aria-pressed={on}
                    className={`m-0 box-border grid min-h-9 w-full grid-cols-[96px_minmax(0,1fr)_40px] items-baseline gap-2 border-0 border-t border-solid border-t-[rgba(23,23,23,0.06)] p-2 text-left hover:!bg-hover ${on ? "bg-[rgba(23,23,23,0.10)]" : "bg-white"}`}
                  >
                    <span className="text-left text-[12px] text-muted">{f.label}</span>
                    <span
                      className={`text-left leading-[18px] [overflow-wrap:anywhere] ${mono ? "font-mono text-[12px]" : "num text-[13px]"} ${fail ? "font-medium text-[#b42318]" : "text-ink"} ${low ? "underline decoration-[#9a3412] decoration-dashed underline-offset-[3px]" : ""}`}
                    >
                      {f.v}
                    </span>
                    <span
                      className={`num text-right text-[12px] ${low ? "font-semibold text-[#9a3412]" : f.human ? "font-medium text-pay" : "text-muted"}`}
                    >
                      {f.human ? "you" : f.c.toFixed(2)}
                    </span>
                  </button>
                );
              })}
          </div>
        )}

        {isJson && (
          <div role="tabpanel" aria-label="JSON" className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 text-[12px] text-muted">
              <span>Challenge output schema. Needs review is sent as not_pay until a person confirms.</span>
              <button
                onClick={() => actions.copy(json, "json")}
                className={`min-h-8 flex-none rounded-lg border border-line-strong bg-white px-3 text-[12px] font-medium text-body ${BS}`}
              >
                {S.copied === "json" ? "Copied" : "Copy JSON"}
              </button>
            </div>
            <pre className="m-0 max-h-[460px] overflow-auto bg-ink px-3.5 py-3 font-mono text-[12px] leading-[18px] text-[#e5e5e5]">{json}</pre>
          </div>
        )}
      </section>
    </div>
  );
}
