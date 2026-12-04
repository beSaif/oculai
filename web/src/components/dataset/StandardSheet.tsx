"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { DOC_FIELDS, showField, type DocField, type DocView } from "@/lib/dataset";
import { fmt } from "@/lib/format";
import { failingFields, scrollToEl } from "./DocPages";

const LABEL = Object.fromEntries(DOC_FIELDS.map((f) => [f.k, f.label])) as Record<DocField, string>;

/** The company every invoice in the data set is addressed to. */
const BUYER = ["Elsinore Research AG", "Kreditorenbuchhaltung", "Austrasse 39", "4052 Basel"];

/**
 * Any invoice, whatever its layout, language or photo, redrawn as one standard sheet from what was read:
 * supplier top left, number and dates top right, totals bottom right, payment at the foot.
 * Every value read is marked like the outlines on the page; a click selects the field.
 * A value that is not on the invoice shows as an empty slot, so a gap stands out.
 */
export function StandardSheet({
  v,
  zoom,
  sel,
  onPick,
}: {
  v: DocView;
  zoom: number;
  sel: DocField | null;
  onPick: (k: DocField) => void;
}) {
  const root = useRef<HTMLElement>(null);
  const fail = failingFields(v);
  const f = v.flat;
  useEffect(() => {
    if (sel) scrollToEl(root.current?.querySelector(`[data-sheet="${sel}"]`), true);
  }, [sel]);

  /** One value on the sheet, marked as read. */
  const val = (k: DocField, cls = "") => {
    const x = f[k];
    const on = sel === k;
    const bad = fail.has(k);
    const diff = v.diffs.includes(k) && !v.edited.includes(k);
    const tone =
      x == null
        ? "border border-dashed border-[rgba(23,23,23,0.28)] bg-transparent text-subtle"
        : bad
          ? "bg-[#fee4e2] text-[#b42318] shadow-[0_0_0_1.5px_#b42318]"
          : diff
            ? "bg-[#fde68a] underline decoration-[#c2410c] decoration-dashed underline-offset-2"
            : "bg-[#fde68a]";
    return (
      <button
        type="button"
        data-sheet={k}
        onClick={() => onPick(k)}
        aria-pressed={on}
        aria-label={`${LABEL[k]}: ${x == null ? "not on the invoice" : showField(k, x)}${bad ? ", a check failed on it" : ""}. Select it`}
        title={x == null ? `${LABEL[k]}: not on the invoice` : LABEL[k]}
        className={`m-0 inline rounded-[3px] px-[3px] py-0 text-left align-baseline [overflow-wrap:anywhere] text-inherit ${tone} ${on ? "outline-2 outline-offset-1 outline-ink" : ""} ${cls}`}
      >
        {x == null ? <span className="text-[0.85em]">{LABEL[k].toLowerCase()} missing</span> : showField(k, x)}
      </button>
    );
  };

  const vat = f.subtotal != null && f.total != null ? Number(f.total) - Number(f.subtotal) : null;
  const cur = f.currency ?? "";

  return (
    <article
      ref={root}
      aria-label="Standardized invoice"
      className="mx-auto box-border bg-[#fdfdfb] px-[7%] pt-[6%] pb-[5%] text-[13px] leading-[1.45] text-body shadow-[0_1px_2px_rgba(23,23,23,0.08),0_8px_24px_rgba(23,23,23,0.10)]"
      style={{ width: `${zoom}%`, fontSize: `${(13 * zoom) / 100}px` }}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="min-w-0 flex-[1_1_240px]">
          <div className="text-[1.35em] leading-tight font-medium text-ink">{val("name")}</div>
          <div className="mt-[0.5em] flex flex-col gap-[0.15em]">
            <span>
              {val("street")} {val("house_number")}
            </span>
            <span>
              {val("zip")} {val("city")}
            </span>
            <span>{val("country")}</span>
            <span className="mt-[0.2em]">
              <Cap>UID</Cap> {val("uid", "font-mono text-[0.92em]")}
            </span>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[2em] leading-none font-normal text-ink">Invoice</div>
          <div className="mt-[0.5em]">
            <Cap>No.</Cap> {val("number", "font-mono text-[0.92em]")}
          </div>
        </div>
      </div>

      <div className="mt-[2.4em] flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <div className="text-[0.8em] text-muted">Bill to</div>
          {BUYER.map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
        <dl className="m-0 grid grid-cols-[auto_auto] items-baseline gap-x-6 gap-y-[0.35em]">
          <dt className="text-muted">Invoice date</dt>
          <dd className="m-0 text-right">{val("issued_on", "num")}</dd>
          <dt className="text-muted">Due date</dt>
          <dd className="m-0 text-right">{val("due_on", "num")}</dd>
          <dt className="text-muted">Currency</dt>
          <dd className="m-0 text-right">{val("currency")}</dd>
        </dl>
      </div>

      <div className="mt-[2.4em] border-t border-ink pt-[0.6em] text-[0.8em] text-muted">
        <div className="flex justify-between">
          <span>Description</span>
          <span>Amount {cur}</span>
        </div>
      </div>
      <div className="border-b border-[rgba(23,23,23,0.12)] py-[0.9em] text-subtle italic">Line items are not extracted; the amounts below are.</div>

      <div className="mt-[1em] ml-auto grid w-[min(100%,22em)] grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-[0.4em]">
        <span className="text-right">Subtotal</span>
        <span className="num text-right">{val("subtotal", "num")}</span>
        <span className="text-right text-muted">VAT, derived</span>
        <span className="num text-right text-muted">{vat == null ? "—" : fmt(vat)}</span>
        <span className="col-span-2 mt-[0.2em] border-t border-ink" />
        <span className="text-right text-[1.15em] font-medium text-ink">Total {cur}</span>
        <span className="num text-right text-[1.15em] font-medium text-ink">{val("total", "num")}</span>
      </div>

      <div className="mt-[2.4em] flex flex-wrap items-baseline gap-x-8 gap-y-[0.4em] border-t border-[rgba(23,23,23,0.16)] pt-[1em]">
        <span>
          <Cap>Pay to</Cap> {f.name ?? "—"}
        </span>
        <span>
          <Cap>IBAN</Cap> {val("iban", "font-mono text-[0.92em]")}
        </span>
        <span>
          <Cap>Reference</Cap> {val("reference", "font-mono text-[0.92em]")}
        </span>
      </div>
      <p className="m-0 mt-[1.6em] text-[0.78em] text-subtle">
        Standardized from the values read on {v.rec.id}.pdf. Open the original to compare.
      </p>
    </article>
  );
}

function Cap({ children }: { children: ReactNode }) {
  return <span className="text-muted">{children}</span>;
}
