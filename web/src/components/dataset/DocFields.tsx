"use client";

import { useState, type FormEvent } from "react";
import { Pencil } from "@/components/invoice/FieldEdit";
import { BP, BS } from "@/components/invoice/ui";
import { DOC_FIELDS, hintOf, isMono, parseField, showField, type DocField, type DocView } from "@/lib/dataset";
import { datasetActions } from "@/lib/dataset-store";

const GROUPS = ["Supplier", "Invoice", "Amounts", "Payment"] as const;

/**
 * The extracted fields of a real invoice. Click a value to correct it; the checks re-run on save.
 * On the train set a field the model read differently from the right answer shows both.
 */
export function DocFields({ v, sectioned = false }: { v: DocView; sectioned?: boolean }) {
  const [edit, setEdit] = useState<{ k: DocField; text: string; err: string } | null>(null);
  const id = v.rec.id;

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    const res = parseField(edit.k, edit.text);
    if ("err" in res) return setEdit({ ...edit, err: res.err });
    datasetActions.setField(id, edit.k, res.v, v.base[edit.k]);
    setEdit(null);
  };

  const row = (k: DocField, label: string) => {
    const val = v.flat[k];
    const wasEdited = v.edited.includes(k);
    const modelDiff = v.diffs.includes(k);
    if (edit?.k === k) {
      const fid = `df-${sectioned ? "p" : "s"}-${k}`;
      return (
        <form key={k} onSubmit={save} aria-label={`Correct ${label}`} className="flex flex-col gap-2 border-t border-[rgba(23,23,23,0.06)] bg-page p-2">
          <label htmlFor={fid} className="text-[12px] leading-4 text-muted">
            {label}
            {hintOf(k) ? ` · ${hintOf(k)}` : ""} · leave empty when it is not on the invoice
          </label>
          <input
            id={fid}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            value={edit.text}
            onChange={(e) => setEdit({ ...edit, text: e.target.value, err: "" })}
            onKeyDown={(e) => e.key === "Escape" && setEdit(null)}
            aria-invalid={!!edit.err}
            className={`box-border h-9 w-full rounded-lg border bg-white px-2.5 text-ink ${isMono(k) ? "font-mono text-[12px]" : "num text-[13px]"} ${edit.err ? "border-[#b42318]" : "border-line-strong"}`}
          />
          {edit.err && (
            <div role="alert" className="text-[12px] leading-4 text-[#b42318]">
              {edit.err}
            </div>
          )}
          <div className="flex gap-2">
            <button type="submit" className={`min-h-8 rounded-lg border border-ink bg-ink px-3 text-[12px] font-medium text-white ${BP}`}>
              Save
            </button>
            <button type="button" onClick={() => setEdit(null)} className={`min-h-8 rounded-lg border border-line-strong bg-white px-3 text-[12px] font-medium text-body ${BS}`}>
              Cancel
            </button>
          </div>
        </form>
      );
    }
    return (
      <button
        key={k}
        type="button"
        onClick={() => setEdit({ k, text: val == null ? "" : showField(k, val), err: "" })}
        aria-label={`Correct ${label}, now ${val == null ? "not on the invoice" : showField(k, val)}`}
        className={`group/v m-0 grid min-h-9 w-full items-baseline gap-2 border-0 border-t border-solid border-t-[rgba(23,23,23,0.06)] bg-transparent p-2 text-left hover:bg-hover ${sectioned ? "grid-cols-[120px_minmax(0,1fr)_auto]" : "grid-cols-[96px_minmax(0,1fr)_auto]"}`}
      >
        <span className="text-[12px] text-muted">{label}</span>
        <span className="min-w-0">
          <span className={`block leading-[18px] [overflow-wrap:anywhere] ${isMono(k) ? "font-mono text-[12px]" : "num text-[13px]"} ${val == null ? "text-muted" : "text-ink"}`}>
            {showField(k, val)}
          </span>
          {wasEdited && (
            <span className="block text-[11px] leading-4 text-muted">
              was <span className="line-through">{showField(k, v.base[k])}</span>
            </span>
          )}
          {modelDiff && (
            <span className="block text-[11px] leading-4 text-[#b42318]">model read {v.model[k] == null ? "nothing" : showField(k, v.model[k])}</span>
          )}
        </span>
        <span className="flex items-center gap-2 text-[12px]">
          {wasEdited && <span className="font-medium text-pay">you</span>}
          <span className="text-muted opacity-0 group-hover/v:opacity-100 group-focus-visible/v:opacity-100">
            <Pencil />
          </span>
        </span>
      </button>
    );
  };

  if (!sectioned) return <div>{DOC_FIELDS.map((f) => row(f.k, f.label))}</div>;
  return (
    <>
      {GROUPS.map((g) => (
        <section key={g} aria-label={g} className="mt-5">
          <h3 className="m-0 pb-1.5 text-[12px] leading-4 font-medium text-muted">{g}</h3>
          {DOC_FIELDS.filter((f) => f.group === g).map((f) => row(f.k, f.label))}
        </section>
      ))}
    </>
  );
}
