"use client";

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { routes } from "@/lib/routes";
import type { Ctx } from "./derive";
import { FieldPopBody } from "./FieldEdit";
import { daysBetween, failNote, fe, pd, type Field, type FieldKey } from "./logic";
import { ParsedView } from "./ParsedView";
import { fmt } from "@/lib/format";
import { actions, type DocMode } from "./store";
import { BP, BS, ChevLeft, ChevRight, PULSE, STAMP, Svg } from "./ui";

const ZOOMS = [100, 125, 150] as const;

interface MarkData {
  v: string;
  cls: string;
  low: boolean;
  fail: boolean;
  c: string;
  note: string;
  f: Field;
  /** Side of the value the pop-up lines up with. */
  right: boolean;
}

const RIGHT_FIELDS: FieldKey[] = ["invoice_number", "invoice_date", "due_date", "po_number", "net_amount", "vat_amount", "total_amount"];
const MODES: ReadonlyArray<readonly [DocMode, string]> = [
  ["original", "Original"],
  ["parsed", "Parsed"],
];

/**
 * A value on the paper, highlighted as read by OCR (amber when low, ringed when a check failed).
 * Hover or focus shows what was extracted; a click opens the editor in place.
 */
function Mark({ p, c }: { p: MarkData | undefined; c: Ctx }) {
  if (!p) return null;
  const fe = c.S.fieldEdit;
  const editing = !!fe && fe.k === p.f.k && fe.at === "doc";
  return (
    <>
      <span
        className="group/mark relative"
        onKeyDown={(e) => {
          if (e.key === "Escape" && editing) actions.cancelFieldEdit();
        }}
      >
        <button
          type="button"
          onClick={() => actions.openFieldEdit(p.f, "doc")}
          aria-label={`${p.f.label}: extracted ${p.f.v}. Correct it`}
          className="m-0 inline cursor-pointer border-0 bg-transparent p-0 text-left [font:inherit] text-inherit"
        >
          <span className={p.cls}>{p.v}</span>
        </button>
        <span
          lang="en"
          className={`absolute top-full z-20 w-[264px] pt-1.5 font-sans text-[13px] leading-5 font-normal tracking-normal whitespace-normal not-italic ${p.right ? "right-0" : "left-0"} ${editing ? "block" : "hidden group-focus-within/mark:block group-hover/mark:block"}`}
        >
          <span className="block rounded-lg border border-[rgba(23,23,23,0.16)] bg-white p-3 text-left text-body shadow-[0_4px_16px_rgba(23,23,23,0.14)]">
            <FieldPopBody c={c} f={p.f} />
          </span>
        </span>
      </span>
      {p.low && <sup className="ml-[3px] font-mono text-[10px] leading-[10px] text-[#9a3412]">{p.c}</sup>}
      {p.fail && (
        <span
          lang="en"
          className="ml-3.5 inline-block -rotate-[1.5deg] font-sans text-[12px] leading-4 font-medium whitespace-nowrap text-[#b42318] italic"
        >
          ← {p.note}
        </span>
      )}
    </>
  );
}

export function DocumentPanel({
  c,
  prevId,
  nextId,
  onSelect,
  onRetry,
}: {
  c: Ctx;
  prevId: string | null;
  nextId: string | null;
  onSelect: (id: string) => void;
  onRetry: () => void;
}) {
  const { inv, d, l, am, S } = c;
  const zoom = S.zoom;
  const parsed = S.docMode === "parsed";

  // ----- paper marks -----
  const pn = (n: number) => (inv.lang === "EN" && inv.cur === "EUR" ? fe(n) : fmt(n));
  const paperVal: Partial<Record<FieldKey, string>> = {
    vendor_name: inv.vendor,
    vat_id: d.vat,
    invoice_number: inv.number,
    invoice_date: pd(inv.date, inv.lang),
    due_date: pd(inv.due, inv.lang),
    po_number: inv.po,
    iban: d.iban,
    net_amount: pn(am.net),
    vat_amount: pn(am.vat),
    total_amount: pn(inv.total),
  };
  const P: Partial<Record<FieldKey, MarkData>> = {};
  c.fields.forEach((f) => {
    const v = paperVal[f.k];
    if (v == null) return;
    const low = f.c < 0.85 && !f.human;
    const fail = f.k === c.ff;
    let cls = "px-px [-webkit-box-decoration-break:clone] [box-decoration-break:clone] ";
    if (fail) cls += "mx-[-3px] rounded-[12px_9px_14px_10px] border-[1.5px] border-solid border-[#b42318] bg-[#fde68a] px-[7px] py-px ";
    else if (low) cls += "rounded-[2px] bg-[#fed7aa] shadow-[inset_0_-2px_0_#c2410c] ";
    else cls += "rounded-[2px] bg-[#fde68a] ";
    if (S.hl === f.k) cls += "outline-2 outline-offset-2 outline-ink outline-solid";
    P[f.k] = { v, cls, low, fail, c: f.c.toFixed(2), note: fail ? failNote(inv, d, am) : "", f, right: RIGHT_FIELDS.includes(f.k) };
  });

  const paperBg = inv.source === "Photo" ? "#f7f3ea" : inv.source === "Scan" ? "#f8f7f3" : "#fdfbf7";
  const paperFont =
    inv.lang === "FR"
      ? "Georgia, 'Times New Roman', serif"
      : inv.lang === "IT"
        ? "'Palatino Linotype', Palatino, Georgia, serif"
        : "'Helvetica Neue', Helvetica, Arial, sans-serif";
  const paperStyle: CSSProperties = {
    fontFamily: paperFont,
    background: paperBg,
    transform: inv.source === "Photo" ? "rotate(-0.6deg)" : undefined,
    ...(zoom === 100 ? { width: "100%", maxWidth: 640 } : { width: 600, zoom: zoom / 100 }),
  };
  const vatLabel = d.rate ? l.vatL : inv.lang === "EN" ? "VAT, reverse charge (0 %)" : l.vatL;
  const terms = l.terms.replace("{n}", String(daysBetween(inv.date, inv.due)));

  // ----- stamp -----
  const dc = c.dc;
  let stamp: ReactNode = null;
  if (dc) {
    const sInk = dc.action === "released" ? "#166534" : dc.action === "lead" ? "#000000" : "#b42318";
    const word = dc.action === "released" ? "Released" : dc.action === "lead" ? "Sent to AP lead" : "Blocked";
    const meta = (dc.hist ? dc.day + ", " : "") + dc.t + " · " + dc.by;
    const sub = dc.override ? (dc.hist ? "Override by AP lead" : "Override, reason on file") : "";
    stamp = (
      <div
        role="img"
        aria-label={`Stamp: ${word}, ${meta}`}
        className={`pointer-events-none absolute top-[46%] right-12 -rotate-6 rounded-md border-[3px] border-double bg-transparent px-4 py-2 text-center font-sans opacity-[0.92] mix-blend-multiply ${dc.fresh ? STAMP : ""}`}
        style={{ borderColor: sInk, color: sInk }}
      >
        <div className="text-[22px] leading-7 font-semibold">{word}</div>
        <div className="text-[12px] leading-4 font-medium">{meta}</div>
        {sub && <div className="text-[11px] leading-[14px]">{sub}</div>}
      </div>
    );
  }

  const tb =
    "inline-flex min-h-9 items-center gap-1 rounded-lg border border-solid bg-white text-[13px] font-medium disabled:cursor-not-allowed " + BS;
  const tbOn = "border-line-strong text-body";
  const tbOff = "border-[#e5e5e5] text-[#d4d4d4]";
  const labelCol = "text-[#6d6a63]";

  return (
    <section aria-label="Original document" className="flex min-w-0 flex-1 flex-col gap-3">
      <div
        role="toolbar"
        aria-label="Document"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-2 py-1.5"
      >
        <div className="flex items-center gap-1">
          <button
            className={`${tb} pr-3 pl-2 ${prevId ? tbOn : tbOff}`}
            onClick={() => prevId && onSelect(prevId)}
            disabled={!prevId}
            aria-label="Previous invoice"
          >
            <ChevLeft />
            Previous
          </button>
          <button
            className={`${tb} pr-2 pl-3 ${nextId ? tbOn : tbOff}`}
            onClick={() => nextId && onSelect(nextId)}
            disabled={!nextId}
            aria-label="Next invoice"
          >
            Next
            <ChevRight />
          </button>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Show" className="flex gap-0.5 rounded-lg border border-line-strong p-0.5">
            {MODES.map(([m, label]) => (
              <button
                key={m}
                onClick={() => actions.setDocMode(m)}
                aria-pressed={S.docMode === m}
                className={`min-h-8 rounded-md border-0 px-3 text-[13px] font-medium ${S.docMode === m ? "bg-ink text-white" : "bg-transparent text-body"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center">
            <button
              disabled
              aria-label="Previous page"
              className="flex size-8 items-center justify-center border-0 bg-transparent text-[#d4d4d4] disabled:cursor-not-allowed"
            >
              <ChevLeft />
            </button>
            <span className="num text-[13px] whitespace-nowrap text-body">1 / {inv.id === "inv-006" ? 4 : 1}</span>
            <button
              disabled
              aria-label="Next page"
              className="flex size-8 items-center justify-center border-0 bg-transparent text-[#d4d4d4] disabled:cursor-not-allowed"
            >
              <ChevRight />
            </button>
          </div>
          <div role="group" aria-label="Zoom" className="flex gap-0.5 rounded-lg border border-line-strong p-0.5">
            {ZOOMS.map((z) => (
              <button
                key={z}
                onClick={() => actions.setZoom(z)}
                aria-pressed={zoom === z}
                disabled={parsed}
                className={`num min-h-8 min-w-11 rounded-md border-0 px-2 text-[13px] font-medium disabled:cursor-not-allowed disabled:opacity-40 ${zoom === z ? "bg-ink text-white" : "bg-transparent text-body"}`}
              >
                {z}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {parsed ? (
        <p className="m-0 px-1 text-[12px] leading-4 text-muted">The extraction, without the paper. Switch to Original to compare a value with what is printed.</p>
      ) : (
      <div aria-label="Legend" className="flex flex-wrap px-1 gap-x-5 gap-y-2 text-[12px] leading-4 text-muted">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="h-2.5 w-[18px] rounded-[2px] bg-[#fde68a]" />
          Read by OCR
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="h-2.5 w-[18px] rounded-[2px] bg-[#fed7aa] shadow-[inset_0_-2px_0_#c2410c]" />
          Below 0.85, check by eye
        </span>
        <span className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="box-border h-2.5 w-[18px] rounded-[6px_4px_7px_5px] border-[1.5px] border-solid border-[#b42318]"
          />
          A check failed here
        </span>
        <span>Hover a value to see what was read, click to correct it</span>
      </div>
      )}

      <div className="box-border flex-1 overflow-auto rounded-lg border border-[rgba(23,23,23,0.10)] bg-hover px-5 py-6">
        {c.isNormal && parsed && <ParsedView c={c} />}
        {c.isNormal && !parsed && (
          <article
            lang={l.code}
            aria-label="Original invoice, page 1"
            className="relative mx-auto box-border px-11 pt-10 pb-12 text-[13px] leading-[19px] text-[#2a2926] shadow-[0_1px_2px_rgba(23,23,23,0.08),0_8px_24px_rgba(23,23,23,0.10)] max-[640px]:px-5 max-[640px]:pt-6 max-[640px]:pb-6"
            style={paperStyle}
          >
            <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
              <div className="min-w-0">
                <div className="text-[19px] leading-[26px] font-bold text-[#141414]">
                  <Mark c={c} p={P.vendor_name} />
                </div>
                <div className="mt-1 text-[#4b4a46]">{d.addr}</div>
                <div className="text-[#4b4a46]">
                  {l.tel} {d.invPhone || d.phone}
                </div>
                <div className="text-[#4b4a46]">
                  {l.vat} <Mark c={c} p={P.vat_id} />
                </div>
              </div>
              <div className="text-right">
                <div className="text-[26px] leading-8 tracking-[0.01em] text-[#141414]">{l.title}</div>
                <div className="mt-1.5">
                  {l.no} <Mark c={c} p={P.invoice_number} />
                </div>
              </div>
            </div>

            <div className="mt-7 mb-6 flex flex-wrap justify-between gap-x-8 gap-y-4">
              <div className="whitespace-pre-line text-[#2a2926]">
                <span className={`mb-0.5 block text-[11px] ${labelCol}`}>{l.to}</span>
                {"Basler Werkstoffe AG\nKreditorenbuchhaltung\nSteinentorstrasse 11\n4051 Basel"}
              </div>
              <div className="grid grid-cols-[auto_auto] content-start gap-x-4 gap-y-1">
                <span className={labelCol}>{l.date}</span>
                <span>
                  <Mark c={c} p={P.invoice_date} />
                </span>
                <span className={labelCol}>{l.due}</span>
                <span>
                  <Mark c={c} p={P.due_date} />
                </span>
                <span className={labelCol}>{l.po}</span>
                <span>
                  <Mark c={c} p={P.po_number} />
                </span>
              </div>
            </div>

            <div
              className={`flex justify-between gap-4 border-t-[1.5px] border-b border-solid border-t-[#2a2926] border-b-[#d9d4ca] py-2 text-[11px] ${labelCol}`}
            >
              <span>{l.desc}</span>
              <span>
                {l.amt} {inv.cur}
              </span>
            </div>
            {am.lines.map((ln, i) => (
              <div key={i} className="flex justify-between gap-4 border-b border-[#ebe7df] py-2.5">
                <span className="min-w-0">{ln.d}</span>
                <span className="num flex-none">{pn(ln.n)}</span>
              </div>
            ))}
            <div className="num mt-3 grid grid-cols-[auto_auto] justify-end gap-x-8 gap-y-1.5 text-right">
              <span className="text-[#4b4a46]">{l.sub}</span>
              <span>
                <Mark c={c} p={P.net_amount} />
              </span>
              <span className="text-[#4b4a46]">{vatLabel}</span>
              <span>
                <Mark c={c} p={P.vat_amount} />
              </span>
              <span className="border-t-[1.5px] border-[#2a2926] pt-2 text-[16px] leading-6 font-bold text-[#141414]">
                {l.total} {inv.cur}
              </span>
              <span className="border-t-[1.5px] border-[#2a2926] pt-2 text-[16px] leading-6 font-bold text-[#141414]">
                <Mark c={c} p={P.total_amount} />
              </span>
            </div>

            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-1 border-t border-[#d9d4ca] pt-3 text-[#4b4a46]">
              <span>
                {l.pay}: {inv.vendor}
              </span>
              <span>
                IBAN <Mark c={c} p={P.iban} />
              </span>
              <span>{d.bank}</span>
            </div>
            <div className={`mt-4 text-[11px] leading-4 ${labelCol}`}>{terms}</div>

            {stamp}
          </article>
        )}

        {c.isLoading && (
          <div
            aria-busy="true"
            aria-label="Loading the original file"
            className="mx-auto box-border max-w-[640px] bg-white px-11 py-10 shadow-[0_1px_2px_rgba(23,23,23,0.08),0_8px_24px_rgba(23,23,23,0.08)]"
          >
            <div role="status" className="mb-7 flex items-center gap-2 text-[13px] text-body">
              <Svg stroke="#171717" join={false}>
                <path d="M12 3a9 9 0 1 0 9 9" />
              </Svg>
              Reading page 1 of 1…
            </div>
            <div className={`flex flex-col gap-3 ${PULSE}`}>
              <div className="flex justify-between">
                <span className="h-[18px] w-[42%] bg-hover" />
                <span className="h-6 w-[24%] bg-hover" />
              </div>
              <span className="h-3 w-[55%] bg-hover" />
              <span className="h-3 w-[36%] bg-hover" />
              <div className="mt-6 flex justify-between">
                <span className="h-14 w-[30%] bg-hover" />
                <span className="h-14 w-[34%] bg-hover" />
              </div>
              <span className="mt-4 h-px bg-[#e5e5e5]" />
              <span className="h-3.5 w-full bg-hover" />
              <span className="h-3.5 w-full bg-hover" />
              <span className="h-3.5 w-full bg-hover" />
              <span className="mt-2 h-3.5 w-[40%] self-end bg-hover" />
              <span className="h-5 w-[30%] self-end bg-hover" />
              <span className="mt-8 h-3 w-[70%] bg-hover" />
            </div>
          </div>
        )}

        {c.isError && (
          <div
            role="alert"
            className="mx-auto my-12 box-border flex max-w-[520px] flex-col items-start gap-3 rounded-lg border border-[rgba(23,23,23,0.10)] bg-white p-8"
          >
            <Svg size={24} stroke="#b42318">
              <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
              <path d="M14 3v5h5" />
              <path d="m10 13 4 4" />
              <path d="m14 13-4 4" />
            </Svg>
            <h2 className="m-0 text-[16px] leading-6 font-medium text-ink">
              Couldn&apos;t load the original file. The extracted data is still shown.
            </h2>
            <p className="m-0 text-[13px] text-muted">
              The file store didn&apos;t answer for <span className="font-mono text-[12px]">{inv.file}</span>. Fields, checks and the
              decision on the right come from the copy read at {inv.received.slice(11, 16)}, so you can still decide.
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              <button
                onClick={onRetry}
                className={`inline-flex min-h-9 items-center gap-2 rounded-lg border border-ink bg-ink px-4 text-[14px] font-medium text-white ${BP}`}
              >
                <Svg>
                  <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                  <path d="M21 3v5h-5" />
                </Svg>
                Retry
              </button>
              <Link className="lnk inline-flex min-h-9 items-center px-2 text-[14px]" href={routes.audit}>
                See ingest log
              </Link>
            </div>
          </div>
        )}
      </div>

    </section>
  );
}
