"use client";

import { useLayoutEffect, useRef } from "react";
import type { Ctx } from "./derive";
import type { Field } from "./logic";
import { Paper } from "./Paper";

export const CROP_W = 380;
const CROP_H = 112;
/** Height of the whole floating card: cut-out, caption, padding and border. */
export const CROP_CARD_H = CROP_H + 42;

/**
 * A cut-out of the original page around one value, floating at a fixed spot on screen.
 * The page is drawn once at full size behind a small window and moved so the value sits in the middle.
 */
export function PaperCrop({ c, f, left, top }: { c: Ctx; f: Field; left: number; top: number }) {
  const win = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const w = win.current;
    const p = page.current;
    const m = p?.querySelector<HTMLElement>(`[data-mark="${f.k}"]`);
    if (!w || !p || !m) return;
    const pr = p.getBoundingClientRect();
    const mr = m.getBoundingClientRect();
    const clamp = (v: number, min: number) => Math.min(0, Math.max(min, v));
    const x = clamp(CROP_W / 2 - (mr.left - pr.left + mr.width / 2), CROP_W - pr.width);
    const y = clamp(CROP_H / 2 - (mr.top - pr.top + mr.height / 2), CROP_H - pr.height);
    p.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    p.style.visibility = "visible";
  }, [f.k, c.inv.id]);

  return (
    <div
      role="tooltip"
      className="pointer-events-none fixed z-50 rounded-lg border border-[rgba(23,23,23,0.16)] bg-white p-1.5 shadow-[0_6px_24px_rgba(23,23,23,0.18)]"
      style={{ left, top, width: CROP_W + 14 }}
    >
      <div ref={win} className="relative overflow-hidden rounded-[5px] bg-hover" style={{ width: CROP_W, height: CROP_H }}>
        <div ref={page} className="invisible absolute top-0 left-0 w-[600px]">
          <Paper c={c} crop focus={f.k} />
        </div>
      </div>
      <div className="flex items-baseline justify-between gap-3 px-1 pt-1.5 text-[12px] leading-4 text-muted">
        <span>
          Original · {f.label} as printed
        </span>
        <span className="font-mono text-[11px]">{c.inv.file}</span>
      </div>
    </div>
  );
}
