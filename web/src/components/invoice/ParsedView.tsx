"use client";

import { useEffect, useState } from "react";
import { fmt } from "@/lib/format";
import type { Ctx } from "./derive";
import { Conf, FieldEditor, isLow, MONO_FIELDS, Pencil } from "./FieldEdit";
import type { FieldKey } from "./logic";
import { CROP_CARD_H, CROP_W, PaperCrop } from "./PaperCrop";
import { actions } from "./store";

const GROUPS: ReadonlyArray<readonly [string, readonly FieldKey[]]> = [
  ["Supplier", ["vendor_name", "vat_id"]],
  ["Invoice", ["invoice_number", "invoice_date", "due_date", "po_number"]],
  ["Amounts", ["currency", "net_amount", "vat_amount", "total_amount"]],
  ["Payment", ["iban"]],
];

/** Fields that are printed on the page as such, so a cut-out exists for them. */
const PRINTED: FieldKey[] = ["vendor_name", "vat_id", "invoice_number", "invoice_date", "due_date", "po_number", "iban", "net_amount", "vat_amount", "total_amount"];

/**
 * The parsed invoice: what the system read, laid out by section. Every value can be corrected here.
 * Pointing at a row floats a cut-out of the original page above it, to compare with what is printed.
 */
export function ParsedView({ c }: { c: Ctx }) {
  const { inv, am, S } = c;
  const byKey = Object.fromEntries(c.fields.map((f) => [f.k, f]));
  const nEdited = c.fields.filter((f) => f.orig != null).length;

  const [crop, setCrop] = useState<{ k: FieldKey; left: number; top: number } | null>(null);
  const show = (k: FieldKey, el: HTMLElement) => {
    if (!PRINTED.includes(k)) return setCrop(null);
    const r = el.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left + 112, window.innerWidth - CROP_W - 22));
    // Above the row; below it when there is no room above.
    const top = r.top - CROP_CARD_H - 6 >= 8 ? r.top - CROP_CARD_H - 6 : r.bottom + 6;
    setCrop({ k, left, top });
  };
  const hide = () => setCrop(null);
  // The cut-out is placed on screen, so it goes away when anything scrolls.
  useEffect(() => {
    if (!crop) return;
    window.addEventListener("scroll", hide, true);
    return () => window.removeEventListener("scroll", hide, true);
  }, [crop]);
  const cropField = crop && !S.fieldEdit ? byKey[crop.k] : null;

  return (
    <article
      aria-label="Parsed invoice"
      className="mx-auto box-border w-full max-w-[640px] bg-white px-8 pt-7 pb-8 text-[13px] leading-5 text-body shadow-[0_1px_2px_rgba(23,23,23,0.08),0_8px_24px_rgba(23,23,23,0.10)] max-[640px]:px-4"
    >
      <h2 className="m-0 text-[17px] leading-6 font-medium text-ink">Parsed invoice</h2>
      <p className="m-0 mt-0.5 text-[12px] leading-4 text-muted">
        What was read from <span className="font-mono">{inv.file}</span>. Point at a value to see it on the original, click to correct it.
        {nEdited > 0 && ` ${nEdited} corrected by you.`}
      </p>

      {GROUPS.map(([title, keys]) => (
        <section key={title} aria-label={title} className="mt-5">
          <h3 className="m-0 border-b border-[rgba(23,23,23,0.16)] pb-1.5 text-[12px] leading-4 font-medium text-muted">{title}</h3>
          {keys.map((k) => {
            const f = byKey[k];
            if (!f) return null;
            const editing = S.fieldEdit?.k === k && S.fieldEdit.at === "doc";
            const fail = k === c.ff;
            const low = isLow(f);
            if (editing)
              return (
                <div key={k} className="border-b border-[rgba(23,23,23,0.06)] bg-page px-2 py-2.5">
                  <FieldEditor c={c} f={f} />
                </div>
              );
            return (
              <div
                key={k}
                onMouseEnter={(e) => show(k, e.currentTarget)}
                onMouseLeave={hide}
                onFocus={(e) => show(k, e.currentTarget)}
                onBlur={hide}
                className={`grid min-h-10 grid-cols-[120px_minmax(0,1fr)_40px] items-center gap-2 border-b border-[rgba(23,23,23,0.06)] ${S.hl === k ? "bg-[rgba(23,23,23,0.06)]" : ""}`}
              >
                <span className="pl-2 text-[12px] text-muted">{f.label}</span>
                <button
                  type="button"
                  onClick={() => actions.openFieldEdit(f, "doc")}
                  aria-label={`Correct ${f.label}, now ${f.v}`}
                  className="group/v m-0 flex min-h-10 min-w-0 items-center gap-2 border-0 bg-transparent p-0 text-left"
                >
                  <span className="min-w-0">
                    <span
                      className={`block leading-[18px] [overflow-wrap:anywhere] ${MONO_FIELDS.includes(k) ? "font-mono text-[12px]" : "num text-[13px]"} ${fail ? "font-medium text-[#b42318]" : "text-ink"} ${low ? "underline decoration-[#9a3412] decoration-dashed underline-offset-[3px]" : ""}`}
                    >
                      {f.v}
                    </span>
                    {f.orig != null && (
                      <span className="block text-[11px] leading-4 text-muted">
                        first read as <span className="line-through">{f.orig}</span>
                      </span>
                    )}
                  </span>
                  <span className="flex-none text-muted opacity-0 group-hover/v:opacity-100 group-focus-visible/v:opacity-100">
                    <Pencil />
                  </span>
                </button>
                <span className="pr-2 text-right">
                  <Conf f={f} />
                </span>
              </div>
            );
          })}
        </section>
      ))}

      <section aria-label="Line items" className="mt-5">
        <h3 className="m-0 border-b border-[rgba(23,23,23,0.16)] pb-1.5 text-[12px] leading-4 font-medium text-muted">
          Line items · {am.lines.length}
        </h3>
        {am.lines.map((ln, i) => (
          <div key={i} className="flex min-h-9 items-center justify-between gap-4 border-b border-[rgba(23,23,23,0.06)] px-2">
            <span className="min-w-0 text-ink">{ln.d}</span>
            <span className="num flex-none text-ink">{fmt(ln.n)}</span>
          </div>
        ))}
      </section>

      {crop && cropField && <PaperCrop c={c} f={cropField} left={crop.left} top={crop.top} />}
    </article>
  );
}
