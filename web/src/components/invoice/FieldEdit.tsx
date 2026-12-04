"use client";

import type { FormEvent } from "react";
import type { Ctx } from "./derive";
import type { Field } from "./logic";
import { actions } from "./store";
import { BP, BS, Svg } from "./ui";

export const MONO_FIELDS = ["iban", "invoice_number", "vat_id", "po_number"];
export const isLow = (f: Field) => f.c < 0.85 && !f.human;

const HINT: Partial<Record<Field["k"], string>> = {
  invoice_date: "dd.mm.yyyy",
  due_date: "dd.mm.yyyy",
  currency: "CHF or EUR",
};

export const Pencil = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
  </Svg>
);

/** The inline editor for one extracted field. Used on the document, in the parsed view and in the fields panel. */
export function FieldEditor({ c, f }: { c: Ctx; f: Field }) {
  const fe = c.S.fieldEdit;
  if (!fe || fe.k !== f.k) return null;
  const id = `fe-${f.k}`;
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    actions.saveFieldEdit(c.inv, f);
  };
  const amount = f.k === "net_amount" || f.k === "vat_amount" || f.k === "total_amount";
  return (
    <form onSubmit={onSubmit} aria-label={`Correct ${f.label}`} className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[12px] leading-4 text-muted">
        {f.label}
        {HINT[f.k] ? ` · ${HINT[f.k]}` : ""}
      </label>
      <input
        id={id}
        autoFocus
        autoComplete="off"
        spellCheck={false}
        inputMode={amount ? "decimal" : undefined}
        value={fe.v}
        onChange={(e) => actions.setFieldEdit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            actions.cancelFieldEdit();
          }
        }}
        aria-invalid={!!fe.err}
        aria-describedby={fe.err ? `${id}-err` : undefined}
        className={`box-border h-9 w-full rounded-lg border bg-white px-2.5 text-[13px] text-ink ${MONO_FIELDS.includes(f.k) ? "font-mono text-[12px]" : "num"} ${fe.err ? "border-[#b42318]" : "border-line-strong"}`}
      />
      {fe.err && (
        <div id={`${id}-err`} role="alert" className="text-[12px] leading-4 text-[#b42318]">
          {fe.err}
        </div>
      )}
      <div className="flex gap-2">
        <button type="submit" className={`min-h-8 rounded-lg border border-ink bg-ink px-3 text-[12px] font-medium text-white ${BP}`}>
          Save
        </button>
        <button
          type="button"
          onClick={actions.cancelFieldEdit}
          className={`min-h-8 rounded-lg border border-line-strong bg-white px-3 text-[12px] font-medium text-body ${BS}`}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Confidence, or "you" when a person set the value. */
export function Conf({ f }: { f: Field }) {
  const low = isLow(f);
  return (
    <span className={`num text-[12px] ${low ? "font-semibold text-[#9a3412]" : f.human ? "font-medium text-pay" : "text-muted"}`}>
      {f.human ? "you" : f.c.toFixed(2)}
    </span>
  );
}

/** What was extracted for a value on the document: shown on hover, and the place to correct it. */
export function FieldPopBody({ c, f }: { c: Ctx; f: Field }) {
  const fe = c.S.fieldEdit;
  const editing = !!fe && fe.k === f.k && fe.at === "doc";
  if (editing) return <FieldEditor c={c} f={f} />;
  const quiet = "min-h-8 border-0 bg-transparent p-0 text-[12px] font-medium text-muted underline underline-offset-[3px] hover:text-ink";
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[12px] leading-4 text-muted">Extracted · {f.label}</span>
        <Conf f={f} />
      </div>
      <div
        className={`mt-1 leading-5 font-medium [overflow-wrap:anywhere] text-ink ${MONO_FIELDS.includes(f.k) ? "font-mono text-[12px]" : "num text-[14px]"}`}
      >
        {f.v}
      </div>
      {f.orig != null && (
        <div className="mt-0.5 text-[12px] leading-4 text-muted">
          Corrected by you. First read as <span className="line-through">{f.orig}</span>
        </div>
      )}
      {isLow(f) && <div className="mt-0.5 text-[12px] leading-4 text-[#9a3412]">Below 0.85, compare with the paper</div>}
      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          onClick={() => actions.openFieldEdit(f, "doc")}
          className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-white px-3 text-[12px] font-medium text-body ${BS}`}
        >
          <Pencil />
          Edit
        </button>
        {f.orig != null && (
          <button type="button" onClick={() => actions.revertField(c.inv, f)} className={quiet}>
            Undo correction
          </button>
        )}
      </div>
    </>
  );
}
