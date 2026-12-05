"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { BP, BS, Pencil } from "@/components/ui";
import { DOC_FIELDS, hintOf, isMono, parseField, showField, type DocField, type DocView } from "@/lib/dataset";
import { datasetActions } from "@/lib/dataset-store";
import type { DocBoxes } from "@/lib/doc-boxes";
import { FieldCrop, failingFields, scrollToEl } from "./DocPages";
import { useT } from "@/lib/i18n";

const LABEL = Object.fromEntries(DOC_FIELDS.map((f) => [f.k, f.label])) as Record<DocField, string>;

/**
 * The values read from a real invoice, one per line: the field, then its value.
 * Click a line to select the field (it is marked on the document), its pencil to correct it; the checks re-run on save.
 * A value a failing check is about shows in red. While correcting, `boxes` gives a cut-out of where the value is printed.
 */
export function DocFields({ v, boxes, sel = null, onSelect }: { v: DocView; boxes?: DocBoxes; sel?: DocField | null; onSelect?: (k: DocField) => void }) {
  const t = useT();
  const [edit, setEdit] = useState<{ k: DocField; text: string; err: string } | null>(null);
  const id = v.rec.id;
  const root = useRef<HTMLDivElement>(null);
  const fail = failingFields(v);
  useEffect(() => {
    if (sel) scrollToEl(root.current?.querySelector(`[data-field="${sel}"]`));
  }, [sel]);

  const crop = (k: DocField, maxW: number) => (boxes?.f[k] && v.base[k] != null ? <FieldCrop id={id} boxes={boxes} k={k} maxW={maxW} /> : null);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    const res = parseField(edit.k, edit.text);
    if ("err" in res) return setEdit({ ...edit, err: res.err });
    datasetActions.setField(id, edit.k, res.v, v.base[edit.k]);
    setEdit(null);
  };

  const form = (k: DocField) => {
    const fid = `df-${k}`;
    return (
      <form key={k} data-field={k} onSubmit={save} aria-label={t("Correct {field}", { field: t(LABEL[k]) })} className="col-span-full flex flex-col gap-2 rounded-md bg-page p-2">
        <label htmlFor={fid} className="text-[12px] leading-4 text-muted">
          {t(LABEL[k])}
          {hintOf(k) ? ` · ${t(hintOf(k)!)}` : ""} · {t("leave empty when it is not on the invoice")}
        </label>
        {crop(k, 260)}
        <input
          id={fid}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={edit!.text}
          onChange={(e) => setEdit({ ...edit!, text: e.target.value, err: "" })}
          onKeyDown={(e) => e.key === "Escape" && setEdit(null)}
          aria-invalid={!!edit!.err}
          className={`box-border h-9 w-full rounded-lg border bg-white px-2.5 text-ink ${isMono(k) ? "font-mono text-[12px]" : "num text-[13px]"} ${edit!.err ? "border-[#b42318]" : "border-line-strong"}`}
        />
        {edit!.err && (
          <div role="alert" className="text-[12px] leading-4 text-[#b42318]">
            {t(edit!.err)}
          </div>
        )}
        <div className="flex gap-2">
          <button type="submit" className={`min-h-8 rounded-lg border border-ink bg-ink px-3 text-[12px] font-medium text-white ${BP}`}>
            {t("Save")}
          </button>
          <button type="button" onClick={() => setEdit(null)} className={`min-h-8 rounded-lg border border-line-strong bg-white px-3 text-[12px] font-medium text-body ${BS}`}>
            {t("Cancel")}
          </button>
        </div>
      </form>
    );
  };

  /** One value: the field on the left, what was read on the right. */
  const row = (k: DocField) => {
    if (edit?.k === k) return form(k);
    const label = t(LABEL[k]);
    const val = v.flat[k];
    const bad = fail.has(k);
    const on = sel === k;
    return (
      <div key={k} data-field={k} className={`group relative rounded-md ${on ? "bg-[rgba(23,23,23,0.06)]" : "hover:bg-hover"}`}>
        <button
          type="button"
          onClick={() => onSelect?.(k)}
          aria-pressed={on}
          aria-label={t(bad ? "{field}, {value}, a check failed on it. Select it" : "{field}, {value}. Select it", {
            field: label,
            value: val == null ? t("not on the invoice") : showField(k, val),
          })}
          className="m-0 flex min-h-8 w-full items-baseline gap-4 border-0 bg-transparent py-1.5 pr-9 pl-2 text-left"
        >
          <span className="w-[7.5rem] flex-none text-[12px] leading-5 text-muted">{label}</span>
          <span
            className={`min-w-0 flex-1 text-right leading-5 [overflow-wrap:anywhere] ${isMono(k) ? "font-mono text-[12px]" : "num text-[13px]"} ${k === "total" ? "font-medium" : ""} ${val == null ? "text-subtle" : bad ? "text-[#b42318]" : "text-ink"}`}
          >
            {val == null ? "—" : showField(k, val)}
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            onSelect?.(k);
            setEdit({ k, text: val == null ? "" : showField(k, val), err: "" });
          }}
          aria-label={t("Correct {field}", { field: label })}
          title={t("Correct {field}", { field: label })}
          className="absolute top-1/2 right-1 grid size-7 -translate-y-1/2 place-items-center rounded-md border-0 bg-transparent p-0 text-muted opacity-0 group-hover:opacity-100 hover:bg-[rgba(23,23,23,0.08)] hover:text-ink focus-visible:opacity-100"
        >
          <Pencil />
        </button>
      </div>
    );
  };

  return (
    <div ref={root} className="mt-2 flex flex-col">
      {DOC_FIELDS.map((d) => row(d.k))}
    </div>
  );
}
