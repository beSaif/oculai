"use client";

import { useEffect, useRef } from "react";
import { fmt } from "@/lib/format";
import { Check, Close } from "./icons";
import type { InboxRow } from "./InvoiceTable";
import { useT } from "@/lib/i18n";

/** Mount animation (the design's `.rise`): fade in and rise 8px. */
export const RISE =
  "transition-[opacity,translate,margin] duration-240 ease-out-soft starting:opacity-0 motion-reduce:transition-none";

const BTN_S =
  "btn-s min-h-11 rounded-lg border border-[#d4d4d4] bg-surface px-5 text-sm font-medium text-body";
const BTN_P =
  "btn-p inline-flex min-h-11 items-center gap-2 rounded-lg border-0 bg-ink px-5 text-sm font-medium text-white";

type DialogProps = {
  rows: InboxRow[];
  total: number;
  onCancel: () => void;
  onRelease: () => void;
};

/** "Release N payments?" confirmation. */
export function ReleaseDialog({ rows, total, onCancel, onRelease }: DialogProps) {
  const t = useT();
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => cancel.current?.focus(), []);
  const hasEur = rows.some((x) => x.cur === "EUR");

  return (
    <>
      <div onClick={onCancel} className="fixed inset-0 z-40 bg-[rgba(23,23,23,0.48)]" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dlg-t"
        aria-describedby="dlg-d"
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
        }}
        className={`${RISE} starting:mt-2 fixed top-1/2 left-1/2 z-41 box-border w-[calc(100%-32px)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface p-6 shadow-[0_16px_48px_rgba(23,23,23,0.24)]`}
      >
        <h2 id="dlg-t" className="m-0 text-xl leading-7 font-medium text-ink">
          {rows.length === 1 ? t("Release 1 payment?") : t("Release {n} payments?", { n: rows.length })}
        </h2>
        <p id="dlg-d" className="m-0 mt-1 mb-4 text-sm leading-[22px] text-muted">
          {t("Each one passed all checks and Apertus decided Pay. They go to today’s payment run at 14:00 and can be pulled back until then.")}
        </p>
        <ul className="m-0 list-none border-t border-[rgba(23,23,23,0.10)] p-0">
          {rows.map((x) => (
            <li key={x.id} className="flex justify-between gap-4 border-b border-[rgba(23,23,23,0.06)] py-2">
              <span className="min-w-0">
                <span className="text-ink">{x.vendor}</span> <span className="mono text-xs text-muted">{x.number}</span>
              </span>
              <span className="num whitespace-nowrap text-ink">
                {x.cur} {fmt(x.total)}
              </span>
            </li>
          ))}
        </ul>
        <div className="flex justify-between gap-4 pt-3 pb-1 font-medium text-ink">
          <span>{t("Total")}</span>
          <span className="num">CHF {fmt(total)}</span>
        </div>
        <p className="m-0 mb-5 text-[13px] leading-5 text-muted">
          {hasEur
            ? t("EUR amounts converted at 0.94 for the total; each payment is sent in its invoice currency.")
            : t("All amounts in CHF.")}
        </p>
        <div className="flex flex-wrap justify-end gap-3">
          <button ref={cancel} type="button" onClick={onCancel} className={BTN_S}>
            {t("Cancel")}
          </button>
          <button type="button" onClick={onRelease} className={BTN_P}>
            <Check />
            {t("Release CHF {amount}", { amount: fmt(total) })}
          </button>
        </div>
      </div>
    </>
  );
}

export type ToastState = { id: number; text: string; undo: (() => void) | null };

/** Dark toast at the bottom of the screen, with optional Undo. */
export function Toast({ toast, onDismiss }: { toast: ToastState | null; onDismiss: () => void }) {
  const t = useT();
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed right-4 bottom-6 left-4 z-50 flex justify-center">
      {toast && (
        <div
          key={toast.id}
          className={`${RISE} starting:translate-y-2 pointer-events-auto flex max-w-[560px] items-center gap-4 bg-ink py-3 pr-3 pl-4 text-sm leading-5 text-white shadow-[0_8px_24px_rgba(23,23,23,0.24)]`}
        >
          <Check width={2} stroke="#16a34a" className="flex-none" />
          <span className="num">{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={toast.undo}
              className="min-h-8 rounded-lg border border-[rgba(255,255,255,0.4)] bg-transparent px-3 text-[13px] font-medium text-white"
            >
              {t("Undo")}
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t("Dismiss")}
            className="inline-flex size-8 items-center justify-center border-0 bg-transparent text-[rgba(255,255,255,0.72)]"
          >
            <Close />
          </button>
        </div>
      )}
    </div>
  );
}
