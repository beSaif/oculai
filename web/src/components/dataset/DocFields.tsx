"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { BP, BS, Pencil } from "@/components/ui";
import {
  DOC_FIELDS,
  hintOf,
  isMono,
  parseField,
  showField,
  type DocField,
  type DocRisks,
  type DocView,
} from "@/lib/dataset";
import { datasetActions } from "@/lib/dataset-store";
import type { DocBoxes } from "@/lib/doc-boxes";
import { FieldCrop, failingFields, scrollToEl } from "./DocPages";

const LABEL = Object.fromEntries(DOC_FIELDS.map((f) => [f.k, f.label])) as Record<DocField, string>;
/** Shorter captions where the sheet puts two fields on one line. */
const SHORT: Partial<Record<DocField, string>> = { house_number: "No." };

/**
 * The extracted fields of a real invoice, laid out as the same invoice sheet for every invoice:
 * supplier top left, invoice number and dates top right, amounts bottom right, payment at the foot.
 * Click a field to select it, its pencil to correct it; the checks re-run on save.
 * A field a failing check is about is marked. On the train set a field the model read differently
 * from the right answer shows both. With `boxes`, each value shows a cut-out of where it is printed;
 * `sel` is the field selected here or on the page, kept in view.
 */
export function DocFields({
  v,
  risks,
  boxes,
  sel = null,
  onSelect,
}: {
  v: DocView;
  risks?: DocRisks;
  boxes?: DocBoxes;
  sel?: DocField | null;
  onSelect?: (k: DocField) => void;
}) {
  const [edit, setEdit] = useState<{ k: DocField; text: string; err: string } | null>(null);
  const id = v.rec.id;
  const root = useRef<HTMLDivElement>(null);
  const fail = failingFields(v);
  useEffect(() => {
    if (sel) scrollToEl(root.current?.querySelector(`[data-field="${sel}"]`));
  }, [sel]);

  const crop = (k: DocField, maxW: number) =>
    boxes?.f[k] && v.base[k] != null ? <FieldCrop id={id} boxes={boxes} k={k} maxW={maxW} /> : null;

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
      <form
        key={k}
        data-field={k}
        onSubmit={save}
        aria-label={`Correct ${LABEL[k]}`}
        className="col-span-full flex flex-col gap-2 rounded-md bg-page p-2"
      >
        <label htmlFor={fid} className="text-[12px] leading-4 text-muted">
          {LABEL[k]}
          {hintOf(k) ? ` · ${hintOf(k)}` : ""} · leave empty when it is not on the invoice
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
            {edit!.err}
          </div>
        )}
        <div className="flex gap-2">
          <button type="submit" className={`min-h-8 rounded-lg border border-ink bg-ink px-3 text-[12px] font-medium text-white ${BP}`}>
            Save
          </button>
          <button
            type="button"
            onClick={() => setEdit(null)}
            className={`min-h-8 rounded-lg border border-line-strong bg-white px-3 text-[12px] font-medium text-body ${BS}`}
          >
            Cancel
          </button>
        </div>
      </form>
    );
  };

  /**
   * One field on the sheet. `line` lays it out as a totals line: label left, value right.
   * `strong` is the total. `maxW` caps the cut-out to the room the field has.
   */
  const cell = (k: DocField, { line = false, strong = false, maxW = 200 }: { line?: boolean; strong?: boolean; maxW?: number } = {}) => {
    if (edit?.k === k) return form(k);
    const label = LABEL[k];
    const short = SHORT[k] ?? label;
    const val = v.flat[k];
    const wasEdited = v.edited.includes(k);
    const modelDiff = v.diffs.includes(k);
    const bad = fail.has(k);
    const on = sel === k;
    const value = (
      <span
        className={`block leading-[18px] [overflow-wrap:anywhere] ${isMono(k) ? "font-mono text-[12px]" : "num text-[13px]"} ${strong ? "font-medium" : ""} ${val == null ? "text-muted" : bad ? "text-[#b42318]" : "text-ink"}`}
      >
        {showField(k, val)}
      </span>
    );
    const notes = (
      <>
        {(on || bad || modelDiff || wasEdited) && crop(k, maxW) && (
          <span className={`mt-1 flex ${line ? "justify-end" : ""}`}>{crop(k, maxW)}</span>
        )}
        {wasEdited && (
          <span className="block text-[11px] leading-4 text-muted">
            was <span className="line-through">{showField(k, v.base[k])}</span>
          </span>
        )}
        {modelDiff && (
          <span className="block text-[11px] leading-4 text-[#b42318]">
            model read {v.model[k] == null ? "nothing" : showField(k, v.model[k])}
          </span>
        )}
      </>
    );
    const showOcrTag =
      risks &&
      risks.mOcr >= 15 &&
      (bad || modelDiff || (val == null && (k === "iban" || k === "uid" || k === "total" || k === "number" || k === "due_on")));
    const caption = (
      <span className={`flex flex-wrap items-baseline justify-between gap-x-2 text-[11px] leading-4 ${bad ? "text-[#b42318]" : strong ? "text-ink" : "text-muted"} ${strong ? "font-medium" : ""}`}>
        <span>
          {short}
          {bad && <span className="text-[#b42318]"> · check failed</span>}
          {wasEdited && <span className="font-medium text-pay"> · you</span>}
        </span>
        {showOcrTag && <span className="num font-medium text-[#7c3aed]">Model risk · OCR {risks.mOcr}</span>}
      </span>
    );
    return (
      <div
        key={k}
        data-field={k}
        className={`group relative min-w-0 rounded-md ${on ? "bg-[rgba(23,23,23,0.06)] shadow-[inset_2px_0_0_#171717]" : "hover:bg-hover"}`}
      >
        <button
          type="button"
          onClick={() => onSelect?.(k)}
          aria-pressed={on}
          aria-label={`${label}, ${val == null ? "not on the invoice" : showField(k, val)}${bad ? ", a check failed on it" : ""}. Select it`}
          className={`m-0 block min-h-9 w-full border-0 bg-transparent py-1.5 pr-8 pl-2 text-left ${line ? "text-right" : ""}`}
        >
          {line ? (
            <span className="flex items-baseline justify-between gap-3">
              {caption}
              {value}
            </span>
          ) : (
            <>
              {caption}
              {value}
            </>
          )}
          {notes}
        </button>
        <button
          type="button"
          onClick={() => {
            onSelect?.(k);
            setEdit({ k, text: val == null ? "" : showField(k, val), err: "" });
          }}
          aria-label={`Correct ${label}`}
          title={`Correct ${label}`}
          className="absolute top-1 right-1 grid size-7 place-items-center rounded-md border-0 bg-transparent p-0 text-muted opacity-60 group-hover:opacity-100 hover:bg-[rgba(23,23,23,0.08)] hover:text-ink focus-visible:opacity-100"
        >
          <Pencil />
        </button>
      </div>
    );
  };

  return (
    <div ref={root} className="@container mt-2 flex flex-col">
      <div className="grid grid-cols-1 gap-x-3 gap-y-3 @min-[380px]:grid-cols-2">
        <Block title="From">
          {cell("name")}
          {cell("uid")}
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)]">
            {cell("street", { maxW: 120 })}
            {cell("house_number", { maxW: 70 })}
          </div>
          <div className="grid grid-cols-[96px_minmax(0,1fr)]">
            {cell("zip", { maxW: 70 })}
            {cell("city", { maxW: 120 })}
          </div>
          {cell("country")}
        </Block>
        <Block title="Invoice">
          {cell("number")}
          {cell("issued_on")}
          {cell("due_on")}
        </Block>
      </div>

      <Block title="Amounts" className="mt-4 border-t border-[rgba(23,23,23,0.10)] pt-3">
        <div className="flex flex-col @min-[380px]:ml-auto @min-[380px]:w-[70%]">
          {cell("currency", { line: true })}
          {cell("subtotal", { line: true })}
          <div className="mt-1 border-t border-ink pt-1">{cell("total", { line: true, strong: true })}</div>
        </div>
      </Block>

      <Block title="Payment" className="mt-4 border-t border-dashed border-[rgba(23,23,23,0.24)] pt-3">
        {cell("iban", { maxW: 300 })}
        {cell("reference", { maxW: 300 })}
      </Block>
    </div>
  );
}

function Block({ title, className = "", children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title} className={`flex min-w-0 flex-col ${className}`}>
      <div className="px-2 pb-1 text-[12px] leading-4 font-medium text-ink">{title}</div>
      {children}
    </div>
  );
}
