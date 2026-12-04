"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import type { Ctx } from "./derive";
import { LOW, type Field } from "./engine";
import { challengeJson } from "./logic";
import { actions } from "./store";
import { BP, BS, Check, Svg } from "./ui";

const MONO_KINDS = new Set(["iban"]);
const MONO_KEYS = new Set(["invoice_number", "vat_id", "po_number"]);

const Pencil = () => (
  <Svg size={15}>
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
    <path d="m13.5 6.5 4 4" />
  </Svg>
);

/** Extracted fields. Click to find on the invoice; edit or confirm any value and the checks re-run (#7). */
export function FieldsPanel({ c }: { c: Ctx }) {
  const { S, fields, isLoading, inv } = c;
  const isJson = S.tab === "json";
  const nLow = c.ev.low.length;
  const nHuman = fields.filter((f) => f.human).length;
  const note = isLoading
    ? "Waiting for OCR"
    : nLow
      ? `${nLow} below ${LOW}: compare with the paper, then confirm or correct`
      : nHuman
        ? `${nHuman} checked by you · checks re-ran`
        : `${fields.length} fields · click one to find it, edit any value`;
  const json = challengeJson(inv, c.ev);
  const tab = (on: boolean) => `min-h-8 rounded-lg border-0 px-3.5 text-[13px] font-medium ${on ? "bg-ink text-white" : "bg-transparent text-body"}`;

  const rows = useRef<Record<string, HTMLDivElement | null>>({});
  useEffect(() => {
    if (S.hl) rows.current[S.hl]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [S.hl]);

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
              fields.map((f) => (
                <div key={f.k} ref={(el) => void (rows.current[f.k] = el)}>
                  <FieldRow c={c} f={f} />
                </div>
              ))}
          </div>
        )}

        {isJson && (
          <div role="tabpanel" aria-label="JSON" className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 text-[12px] text-muted">
              <span>Challenge output, with your edits applied. Payable after fix is sent as pay.</span>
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

function FieldRow({ c, f }: { c: Ctx; f: Field }) {
  const { S, inv } = c;
  const low = f.c < LOW;
  const fail = f.k === c.ff && c.outcome === "not_pay";
  const on = S.hl === f.k;
  const mono = MONO_KINDS.has(f.kind) || MONO_KEYS.has(f.k);
  const editing = S.draft && S.draft.id === inv.id && S.draft.k === f.k ? S.draft : null;

  if (editing) {
    const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        e.preventDefault();
        actions.saveField(inv);
      } else if (e.key === "Escape") actions.cancelField();
    };
    const hint = f.kind === "date" ? "dd.mm.yyyy" : f.kind === "amount" ? "e.g. 742.50" : f.kind === "iban" ? "CH.. .... ...." : "";
    return (
      <div className="border-t border-[rgba(23,23,23,0.06)] bg-page px-2 py-2.5">
        <label htmlFor={`fe-${f.k}`} className="flex items-baseline justify-between text-[12px] text-muted">
          <span>
            Edit {f.label.toLowerCase()} <span className="text-subtle">· read as</span> <span className="font-mono text-[11px] text-body">{f.read}</span>
          </span>
          {hint && <span className="text-[11px] text-subtle">{hint}</span>}
        </label>
        <input
          id={`fe-${f.k}`}
          autoFocus
          value={editing.v}
          onChange={(e) => actions.setDraft(e.target.value)}
          onKeyDown={onKey}
          aria-invalid={!!editing.err}
          aria-describedby={editing.err ? `fe-${f.k}-err` : undefined}
          inputMode={f.kind === "amount" ? "decimal" : undefined}
          className={`mt-1 box-border h-9 w-full rounded-lg border bg-white px-3 text-[14px] text-ink outline-none focus:border-ink ${mono ? "font-mono text-[13px]" : "num"} ${editing.err ? "border-[#b42318]" : "border-line-strong"}`}
        />
        {editing.err && (
          <div id={`fe-${f.k}-err`} role="alert" className="mt-1 text-[12px] text-[#b42318]">
            {editing.err}
          </div>
        )}
        <div className="mt-2 flex items-center gap-2">
          <button onClick={() => actions.saveField(inv)} className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-ink bg-ink px-3 text-[13px] font-medium text-white ${BP}`}>
            <Check size={14} />
            Save
          </button>
          <button onClick={actions.cancelField} className="min-h-8 border-0 bg-transparent px-2 text-[13px] font-medium text-muted hover:text-ink">
            Cancel
          </button>
          <span className="ml-auto text-[11px] text-subtle">Checks re-run on save · logged</span>
        </div>
      </div>
    );
  }

  const iconBtn = "flex size-8 items-center justify-center rounded-md border-0 bg-transparent text-muted hover:bg-hover hover:text-ink";
  return (
    <div
      className={`group grid min-h-9 grid-cols-[96px_minmax(0,1fr)_40px_64px] items-center gap-2 border-t border-[rgba(23,23,23,0.06)] py-1 pl-2 ${
        on ? "bg-[rgba(23,23,23,0.07)]" : f.human ? "bg-[#f5f9ff]" : "bg-white hover:bg-page"
      }`}
    >
      <button onClick={() => actions.toggleHl(f.k)} aria-pressed={on} className="col-span-2 grid min-h-8 grid-cols-subgrid items-baseline border-0 bg-transparent p-0 text-left">
        <span className="text-[12px] text-muted">{f.label}</span>
        <span className="min-w-0">
          <span
            className={`block leading-[18px] [overflow-wrap:anywhere] ${mono ? "font-mono text-[12px]" : "num text-[13px]"} ${fail ? "font-medium text-[#b42318]" : f.human ? "font-medium text-[#1d4ed8]" : "text-ink"} ${low ? "underline decoration-[#9a3412] decoration-dashed underline-offset-[3px]" : ""}`}
          >
            {f.v}
          </span>
          {f.human && f.edit?.kind === "edit" && (
            <span className="block text-[11px] leading-4 text-subtle">
              read <span className="font-mono line-through">{f.read}</span>
            </span>
          )}
        </span>
      </button>
      <span className={`num text-right text-[12px] ${low ? "font-semibold text-[#9a3412]" : f.human ? "font-medium text-[#1d4ed8]" : "text-muted"}`}>
        {f.human ? "you" : f.c.toFixed(2)}
      </span>
      <span className="flex justify-end gap-0.5 pr-1">
        {low && (
          <button onClick={() => actions.confirmField(inv, f.k)} aria-label={`Confirm ${f.label} as read`} title="Correct as read" className={`${iconBtn} text-pay`}>
            <Check size={15} />
          </button>
        )}
        {f.human ? (
          <button onClick={() => actions.revertField(inv, f.k)} aria-label={`Reset ${f.label}`} title="Back to what the model read" className={iconBtn}>
            <Svg size={15}>
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </Svg>
          </button>
        ) : (
          <button
            onClick={() => actions.startField(inv.id, f.k, f.v)}
            aria-label={`Edit ${f.label}`}
            title="Edit"
            className={`${iconBtn} opacity-60 group-hover:opacity-100 focus-visible:opacity-100`}
          >
            <Pencil />
          </button>
        )}
      </span>
    </div>
  );
}
