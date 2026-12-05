/** Small building blocks shared by the Settings sections. */

import { Fragment, type ReactNode } from "react";

/**
 * Fills `{name}` slots in an already translated sentence with elements, so a sentence with inline
 * markup stays one string and translators can move the pieces.
 */
export function rich(s: string, parts: Record<string, ReactNode>): ReactNode {
  return s.split(/\{(\w+)\}/g).map((p, i) => (i % 2 ? <Fragment key={i}>{p in parts ? parts[p] : `{${p}}`}</Fragment> : p));
}

/** The design's `.tr` transition. */
export const TR =
  "transition-[background-color,border-color,color,transform] duration-150 ease-out-soft motion-reduce:transition-none";

/** Visually hidden, still read by screen readers. */
export const SR = "absolute h-px w-px overflow-hidden [clip:rect(0,0,0,0)]";

/** Secondary pill (`.pill-s`), 36px high. */
export const PILL_S = `${TR} min-h-9 rounded-lg border border-line-strong bg-white text-[13px] font-medium text-body enabled:hover:border-muted enabled:hover:bg-hover disabled:cursor-not-allowed`;

/** Primary pill (`.pill-p`), 36px high. */
export const PILL_P = `${TR} min-h-9 rounded-lg border-0 bg-ink text-[13px] font-medium text-white enabled:hover:bg-[#2a2a2a] enabled:active:bg-black disabled:cursor-not-allowed`;

/** Native select as drawn in the design. */
export const SELECT =
  "min-h-9 rounded-none border border-line-strong bg-white px-2.5 text-sm text-ink disabled:cursor-not-allowed";

/** Text input with a left-aligned mono value (paths, IBAN). */
export const TEXT_INPUT =
  "mono box-border min-h-9 w-full rounded-none border border-line-strong px-3 text-[13px] text-ink";

/** The design's numeric input: right-aligned, red border when invalid, grey when disabled. */
export function numInputClass(bad: boolean, disabled = false): string {
  return [
    "num box-border min-h-9 rounded-none border px-2.5 text-right text-sm disabled:cursor-not-allowed",
    disabled ? "bg-page text-muted" : "bg-white text-ink",
    bad ? "border-stop" : "border-line-strong",
  ].join(" ");
}

export function Switch({
  on,
  onToggle,
  labelledBy,
  disabled = false,
}: {
  on: boolean;
  onToggle: () => void;
  labelledBy: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelledBy}
      onClick={onToggle}
      disabled={disabled}
      className={`${TR} box-border flex h-6 w-11 flex-none rounded-lg border-0 p-0.5 disabled:cursor-not-allowed ${
        on ? "justify-end" : "justify-start"
      } ${disabled ? "bg-hover" : on ? "bg-ink" : "bg-line-strong"}`}
    >
      <span className={`${TR} h-5 w-5 rounded-[10px] bg-white shadow-[0_1px_2px_rgba(23,23,23,0.2)]`} />
    </button>
  );
}

/** "12'400" with the given number of decimals. */
export function fmtN(n: number, dec = 2): string {
  const [a, b] = Math.abs(n).toFixed(dec).split(".");
  return a.replace(/\B(?=(\d{3})+(?!\d))/g, "'") + (b ? "." + b : "");
}

/** Parses "12'400", "12 400" or "0,85". NaN when it is not a number. */
export function parseNum(s: string): number {
  return parseFloat(String(s).replace(/['\s]/g, "").replace(",", "."));
}
