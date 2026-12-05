"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DOC_FIELDS, showField, type DocField, type DocView } from "@/lib/dataset";
import { fitWidth, pageSrc, qrOf, type DocBoxes } from "@/lib/doc-boxes";
import { RISE } from "@/components/ui";
import { fmt } from "@/lib/format";
import { FieldCrop, failingFields, scrollToEl } from "./DocPages";
import { useLocale, useT } from "@/lib/i18n";

const LABEL = Object.fromEntries(DOC_FIELDS.map((f) => [f.k, f.label])) as Record<DocField, string>;

/** The sheet keeps the shape of an A4 page, and its type scales with its width so it always fits like one. */
export const SHEET_A = 1.414;
const TYPE = 0.022;

/** The company every invoice in the data set is addressed to. */
const BUYER = ["Elsinore Research AG", "Kreditorenbuchhaltung", "Austrasse 39", "4052 Basel"];

/**
 * Any invoice, whatever its layout, language or photo, redrawn as one standard sheet from what was read:
 * supplier top left, number and dates top right, totals bottom right, payment at the foot.
 * Every value read is marked like the outlines on the page; a click selects the field.
 * A value that is not on the invoice shows as an empty slot, so a gap stands out.
 * With `boxes`, pointing at a value shows the cut-out of the original page where it was read,
 * and the payment block at the foot carries the invoice's own QR code, cut from the page, as on a Swiss QR-bill.
 */
export function StandardSheet({ v, boxes, zoom, sel, onPick }: { v: DocView; boxes?: DocBoxes; zoom: number; sel: DocField | null; onPick: (k: DocField) => void }) {
  const t = useT();
  const locale = useLocale();
  const root = useRef<HTMLElement>(null);
  const fail = failingFields(v);
  const f = v.flat;
  // The value being pointed at and where it sits on screen, for the cut-out above it.
  const [peek, setPeek] = useState<{ k: DocField; r: DOMRect } | null>(null);
  useEffect(() => {
    if (!peek) return;
    const off = () => setPeek(null);
    window.addEventListener("scroll", off, true);
    return () => window.removeEventListener("scroll", off, true);
  }, [peek]);
  useEffect(() => {
    if (sel) scrollToEl(root.current?.querySelector(`[data-sheet="${sel}"]`), true);
  }, [sel]);

  /** A field name inside a sentence: lower case, except acronyms (IBAN, UID, ZIP) and German nouns. */
  const inLine = (k: DocField) => {
    const s = t(LABEL[k]);
    return locale === "de" || s === s.toUpperCase() ? s : s.toLowerCase();
  };

  /** One value on the sheet, marked as read. */
  const val = (k: DocField, cls = "") => {
    const x = f[k];
    const label = t(LABEL[k]);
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
        onMouseEnter={(e) => x != null && boxes?.f[k] && setPeek({ k, r: e.currentTarget.getBoundingClientRect() })}
        onMouseLeave={() => setPeek(null)}
        onFocus={(e) => x != null && boxes?.f[k] && setPeek({ k, r: e.currentTarget.getBoundingClientRect() })}
        onBlur={() => setPeek(null)}
        aria-pressed={on}
        aria-label={t(bad ? "{field}: {value}, a check failed on it. Select it" : "{field}: {value}. Select it", {
          field: label,
          value: x == null ? t("not on the invoice") : showField(k, x),
        })}
        title={x == null ? t("{field}: not on the invoice", { field: label }) : boxes?.f[k] ? undefined : label}
        className={`m-0 inline rounded-[3px] px-[3px] py-0 text-left align-baseline [overflow-wrap:anywhere] text-inherit ${tone} ${on ? "outline-2 outline-offset-1 outline-ink" : ""} ${cls}`}
      >
        {x == null ? <span className="text-[0.85em]">{t("{field} missing", { field: inLine(k) })}</span> : showField(k, x)}
      </button>
    );
  };

  const vat = f.subtotal != null && f.total != null ? Number(f.total) - Number(f.subtotal) : null;
  const cur = f.currency ?? "";
  const qr = boxes ? qrOf(v.rec.id) : undefined;

  return (
    <article
      ref={root}
      aria-label={t("Standardized invoice")}
      className="mx-auto box-border flex flex-col bg-[#fdfdfb] px-[7%] pt-[6%] pb-[5%] text-[13px] leading-[1.45] text-body shadow-[0_1px_2px_rgba(23,23,23,0.08),0_8px_24px_rgba(23,23,23,0.10)]"
      style={{ width: fitWidth(SHEET_A, zoom), aspectRatio: `1 / ${SHEET_A}`, fontSize: `calc(${fitWidth(SHEET_A, zoom)} * ${TYPE})` }}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-[2.4em] gap-y-[1.2em]">
        <div className="min-w-0 flex-[1_1_18em]">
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
          <div className="text-[2em] leading-none font-normal text-ink">{t("Invoice")}</div>
          <div className="mt-[0.5em]">
            <Cap>{t("No.")}</Cap> {val("number", "font-mono text-[0.92em]")}
          </div>
        </div>
      </div>

      <div className="mt-[2.4em] flex flex-wrap items-start justify-between gap-x-[2.4em] gap-y-[1.2em]">
        <div className="min-w-0">
          <div className="text-[0.8em] text-muted">{t("Bill to")}</div>
          {BUYER.map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
        <dl className="m-0 grid grid-cols-[auto_auto] items-baseline gap-x-[1.8em] gap-y-[0.35em]">
          <dt className="text-muted">{t("Invoice date")}</dt>
          <dd className="m-0 text-right">{val("issued_on", "num")}</dd>
          <dt className="text-muted">{t("Due date")}</dt>
          <dd className="m-0 text-right">{val("due_on", "num")}</dd>
          <dt className="text-muted">{t("Currency")}</dt>
          <dd className="m-0 text-right">{val("currency")}</dd>
        </dl>
      </div>

      <div className="mt-[2.4em] border-t border-ink pt-[0.6em] text-[0.8em] text-muted">
        <div className="flex justify-between">
          <span>{t("Description")}</span>
          <span>
            {t("Amount")} {cur}
          </span>
        </div>
      </div>
      <div className="border-b border-[rgba(23,23,23,0.12)] py-[0.9em] text-subtle italic">{t("Line items are not extracted; the amounts below are.")}</div>

      <div className="mt-[1em] ml-auto grid w-[min(100%,22em)] grid-cols-[1fr_auto] items-baseline gap-x-[1.8em] gap-y-[0.4em]">
        <span className="text-right">{t("Subtotal")}</span>
        <span className="num text-right">{val("subtotal", "num")}</span>
        <span className="text-right text-muted">{t("VAT, derived")}</span>
        <span className="num text-right text-muted">{vat == null ? "—" : fmt(vat)}</span>
        <span className="col-span-2 mt-[0.2em] border-t border-ink" />
        <span className="text-right text-[1.15em] font-medium text-ink">
          {t("Total")} {cur}
        </span>
        <span className="num text-right text-[1.15em] font-medium text-ink">{val("total", "num")}</span>
      </div>

      {qr ? (
        <div className="mt-auto flex items-start gap-[1.6em] border-t border-dashed border-[rgba(23,23,23,0.4)] pt-[1.2em]">
          <div className="flex-none">
            <div className="mb-[0.5em] text-[0.95em] font-medium text-ink">{t("Payment part")}</div>
            <QrCut id={v.rec.id} boxes={boxes!} qr={qr} />
          </div>
          <dl className="m-0 mt-[1.9em] flex min-w-0 flex-col gap-[0.55em]">
            <div>
              <dt className="text-[0.8em] text-muted">{t("Account / Payable to")}</dt>
              <dd className="m-0">{val("iban", "font-mono text-[0.92em]")}</dd>
              <dd className="m-0">{f.name ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[0.8em] text-muted">{t("Reference")}</dt>
              <dd className="m-0">{val("reference", "font-mono text-[0.92em]")}</dd>
            </div>
            <div className="flex gap-[2em]">
              <div>
                <dt className="text-[0.8em] text-muted">{t("Currency")}</dt>
                <dd className="m-0">{cur || "—"}</dd>
              </div>
              <div>
                <dt className="text-[0.8em] text-muted">{t("Amount")}</dt>
                <dd className="num m-0">{f.total == null ? "—" : fmt(Number(f.total))}</dd>
              </div>
            </div>
          </dl>
        </div>
      ) : (
        <div className="mt-auto flex flex-wrap items-baseline gap-x-[2.4em] gap-y-[0.4em] border-t border-[rgba(23,23,23,0.16)] pt-[1em]">
          <span>
            <Cap>{t("Pay to")}</Cap> {f.name ?? "—"}
          </span>
          <span>
            <Cap>IBAN</Cap> {val("iban", "font-mono text-[0.92em]")}
          </span>
          <span>
            <Cap>{t("Reference")}</Cap> {val("reference", "font-mono text-[0.92em]")}
          </span>
        </div>
      )}
      <p className="m-0 mt-[1.6em] text-[0.78em] text-subtle">{t("Standardized from the values read on {file}. Open the original to compare.", { file: v.rec.uploaded?.name ?? `${v.rec.id}.pdf` })}</p>
      {peek && boxes && <Peek id={v.rec.id} boxes={boxes} k={peek.k} r={peek.r} bad={fail.has(peek.k)} />}
    </article>
  );
}

/** The invoice's QR code, cut from its page: a square window onto the page image. */
function QrCut({ id, boxes, qr }: { id: string; boxes: DocBoxes; qr: NonNullable<ReturnType<typeof qrOf>> }) {
  const [p, x1, y1, x2] = qr;
  const t = useT();
  const a = boxes.pg[p]?.a ?? 1.414;
  const cw = x2 - x1;
  return (
    <span data-sheet="qr" className="relative block size-[9.5em] overflow-hidden bg-white" title={t("QR code as printed on page {n}", { n: p + 1 })}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a window onto the page image, positioned by hand */}
      <img
        src={pageSrc(id, p)}
        alt={t("QR code from page {n} of the original", { n: p + 1 })}
        draggable={false}
        className="absolute block max-w-none mix-blend-multiply grayscale contrast-[1.8] brightness-[1.12] select-none"
        style={{ width: `${100 / cw}%`, height: `${(100 * a) / cw}%`, left: `${(-100 * x1) / cw}%`, top: `${(-100 * y1 * a) / cw}%` }}
      />
    </span>
  );
}

/** The original page around one value, floating just above it. */
function Peek({ id, boxes, k, r, bad }: { id: string; boxes: DocBoxes; k: DocField; r: DOMRect; bad: boolean }) {
  const t = useT();
  const above = r.top > 120;
  const left = Math.min(Math.max(8, r.left + r.width / 2), window.innerWidth - 8);
  // On the body, so the viewer's containment and scrolling cannot clip or shift it.
  return createPortal(
    <div role="tooltip" className="pointer-events-none fixed z-50 -translate-x-1/2" style={{ left, ...(above ? { bottom: window.innerHeight - r.top + 8 } : { top: r.bottom + 8 }) }}>
      <div className={`${RISE} rounded-lg border border-[rgba(23,23,23,0.14)] bg-white p-2 shadow-[0_8px_24px_rgba(23,23,23,0.16)]`}>
        <div className="mb-1.5 flex items-baseline justify-between gap-4 text-[11px] leading-4">
          <span className="font-medium text-ink">{t(LABEL[k])}</span>
          <span className={bad ? "text-[#b42318]" : "text-muted"}>{bad ? t("check failed") : t("on the original, page {n}", { n: boxes.f[k]![0] + 1 })}</span>
        </div>
        <FieldCrop id={id} boxes={boxes} k={k} maxW={340} h={38} />
      </div>
    </div>,
    document.body,
  );
}

function Cap({ children }: { children: ReactNode }) {
  return <span className="text-muted">{children}</span>;
}
