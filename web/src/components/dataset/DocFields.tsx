"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { BP, BS, Pencil } from "@/components/ui";
import {
  DOC_FIELDS,
  hintOf,
  isMono,
  parseField,
  showField,
  type DocField,
  type DocView,
} from "@/lib/dataset";
import { datasetActions } from "@/lib/dataset-store";
import type { DocBoxes } from "@/lib/doc-boxes";
import { FieldCrop, scrollToEl } from "./DocPages";

/**
 * The extracted fields of a real invoice. Click a row to select it, its pencil to correct it; the checks re-run on save.
 * On the train set a field the model read differently from the right answer shows both.
 * With `boxes`, each value shows a cut-out of where it is printed; `sel` is the field selected
 * here or on the page, kept in view.
 */
export function DocFields({
  v,
  boxes,
  sel = null,
  onSelect,
}: {
  v: DocView;
  boxes?: DocBoxes;
  sel?: DocField | null;
  onSelect?: (k: DocField) => void;
}) {
  const [edit, setEdit] = useState<{
    k: DocField;
    text: string;
    err: string;
  } | null>(null);
  const id = v.rec.id;
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sel) scrollToEl(root.current?.querySelector(`[data-field="${sel}"]`));
  }, [sel]);
  const crop = (k: DocField) =>
    boxes?.f[k] && v.base[k] != null ? (
      <span className="mt-1 block">
        <FieldCrop id={id} boxes={boxes} k={k} maxW={260} />
      </span>
    ) : null;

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
      const fid = `df-${k}`;
      return (
        <form
          key={k}
          data-field={k}
          onSubmit={save}
          aria-label={`Correct ${label}`}
          className="flex flex-col gap-2 border-t border-[rgba(23,23,23,0.06)] bg-page p-2"
        >
          <label htmlFor={fid} className="text-[12px] leading-4 text-muted">
            {label}
            {hintOf(k) ? ` · ${hintOf(k)}` : ""} · leave empty when it is not on
            the invoice
          </label>
          {crop(k)}
          <input
            id={fid}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            value={edit.text}
            onChange={(e) =>
              setEdit({ ...edit, text: e.target.value, err: "" })
            }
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
            <button
              type="submit"
              className={`min-h-8 rounded-lg border border-ink bg-ink px-3 text-[12px] font-medium text-white ${BP}`}
            >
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
    }
    return (
      <div
        key={k}
        data-field={k}
        className={`grid grid-cols-[96px_minmax(0,1fr)_auto] items-baseline border-t border-[rgba(23,23,23,0.06)] hover:bg-hover ${sel === k ? "bg-[rgba(23,23,23,0.06)] shadow-[inset_2px_0_0_#171717]" : ""}`}
      >
        <button
          type="button"
          onClick={() => onSelect?.(k)}
          aria-pressed={sel === k}
          aria-label={`${label}, ${val == null ? "not on the invoice" : showField(k, val)}. Select it`}
          className="col-span-2 m-0 grid min-h-9 grid-cols-subgrid items-baseline gap-2 border-0 bg-transparent p-2 pr-0 text-left"
        >
          <span className="text-[12px] text-muted">{label}</span>
          <span className="min-w-0">
            <span
              className={`block leading-[18px] [overflow-wrap:anywhere] ${isMono(k) ? "font-mono text-[12px]" : "num text-[13px]"} ${val == null ? "text-muted" : "text-ink"}`}
            >
              {showField(k, val)}
            </span>
            {crop(k)}
            {wasEdited && (
              <span className="block text-[11px] leading-4 text-muted">
                was{" "}
                <span className="line-through">{showField(k, v.base[k])}</span>
              </span>
            )}
            {modelDiff && (
              <span className="block text-[11px] leading-4 text-[#b42318]">
                model read{" "}
                {v.model[k] == null ? "nothing" : showField(k, v.model[k])}
              </span>
            )}
          </span>
        </button>
        <span className="flex items-center gap-1 self-start pt-1 pr-1 pl-2 text-[12px]">
          {wasEdited && <span className="font-medium text-pay">you</span>}
          <button
            type="button"
            onClick={() => {
              onSelect?.(k);
              setEdit({
                k,
                text: val == null ? "" : showField(k, val),
                err: "",
              });
            }}
            aria-label={`Correct ${label}`}
            title={`Correct ${label}`}
            className="grid size-7 place-items-center rounded-md border-0 bg-transparent p-0 text-muted hover:bg-[rgba(23,23,23,0.08)] hover:text-ink"
          >
            <Pencil />
          </button>
        </span>
      </div>
    );
  };

  return <div ref={root}>{DOC_FIELDS.map((f) => row(f.k, f.label))}</div>;
}
