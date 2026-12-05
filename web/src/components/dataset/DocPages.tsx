"use client";

import { useEffect, useRef, useState } from "react";
import { DOC_FIELDS, showField, type DocField, type DocView, type OcrLowBox } from "@/lib/dataset";
import { corners, pageSrc, type DocBoxes } from "@/lib/doc-boxes";

const LABEL = Object.fromEntries(DOC_FIELDS.map((f) => [f.k, f.label])) as Record<DocField, string>;

/** The fields each failing check is about, so the page can ring them. */
const CHECK_FIELDS: Record<string, DocField[]> = {
  vendor: ["uid", "name"],
  blacklist: ["uid", "iban", "name"],
  iban: ["iban"],
  reference: ["reference"],
  duplicate: ["number"],
  complete: ["number", "total", "issued_on", "due_on", "currency", "iban", "uid"],
  dates: ["issued_on", "due_on"],
  amounts: ["subtotal", "total"],
};
/** Scrolls the nearest scrolling box around `el` so `el` is in view, without moving the window. */
export function scrollToEl(el: Element | null | undefined, center = false) {
  if (!el) return;
  let box = el.parentElement;
  while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  if (!box) return;
  const b = box.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const inView = r.top >= b.top && r.bottom <= b.bottom && r.left >= b.left && r.right <= b.right;
  if (inView) return;
  const top = box.scrollTop + r.top - b.top - (center ? (b.height - r.height) / 2 : r.top < b.top ? 8 : b.height - r.height - 8);
  const left = box.scrollLeft + r.left - b.left - (b.width - r.width) / 2;
  box.scrollTo({ top, left: box.scrollWidth > box.clientWidth ? left : box.scrollLeft, behavior: "smooth" });
}

export const failingFields = (v: DocView) => new Set(v.failing.flatMap((c) => CHECK_FIELDS[c.key] ?? []));

/**
 * The pages of a real invoice with every value that was found on them outlined.
 * Pointing at an outline says which field it is and what was read; a click selects the field.
 * When a field is selected elsewhere, its page scrolls into view.
 */
export function DocPages({
  v,
  boxes,
  photo,
  compare = false,
  enhance = true,
  zoom,
  sel,
  onPick,
  onMissing,
}: {
  v: DocView;
  boxes: DocBoxes;
  photo: boolean;
  compare?: boolean;
  enhance?: boolean;
  zoom: number;
  sel: DocField | null;
  onPick: (k: DocField) => void;
  onMissing: () => void;
}) {
  const id = v.rec.id;
  const root = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<DocField | null>(null);
  const [hoverOcr, setHoverOcr] = useState<{ p: number; idx: number; box: OcrLowBox } | null>(null);
  const [splitPct, setSplitPct] = useState(50);
  const fail = failingFields(v);
  const ocrLowBoxes = v.rec.diag?.ocrLowBoxes ?? [];
  const fields = (Object.keys(boxes.f) as DocField[]).filter((k) => v.base[k] != null);

  useEffect(() => {
    if (!sel) return;
    scrollToEl(root.current?.querySelector(`[data-box="${sel}"]`), true);
  }, [sel, photo, compare, id]);

  const imgFilter = enhance ? { filter: "contrast(1.20) brightness(1.05)" } : undefined;

  return (
    <div ref={root} className="flex flex-col items-center gap-4" style={{ width: `${zoom}%` }}>
      {boxes.pg.map((shape, p) => {
        const canCompare = compare && !!shape.photo;
        const usePhoto = !canCompare && photo && !!shape.photo;
        const a = usePhoto ? shape.photo!.a : shape.a;
        const here = fields.filter((k) => boxes.f[k]![0] === p);
        const lowHere = ocrLowBoxes.filter((b) => b[0] === p);
        return (
          <div
            key={`${p}-${usePhoto}-${canCompare}`}
            className="relative w-full bg-white shadow-[0_1px_2px_rgba(23,23,23,0.08),0_8px_24px_rgba(23,23,23,0.10)]"
            style={{ aspectRatio: `1 / ${a}` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route, sized by the box above */}
            <img
              src={pageSrc(id, p, usePhoto)}
              alt={`Page ${p + 1} of ${boxes.pg.length}${usePhoto ? ", as photographed" : ""}`}
              onError={onMissing}
              className="absolute inset-0 block h-full w-full select-none"
              style={imgFilter}
              draggable={false}
            />
            {canCompare && (
              <>
                <div
                  className="pointer-events-none absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={pageSrc(id, p, true)}
                    alt={`Original photo of page ${p + 1}`}
                    onError={onMissing}
                    className="absolute inset-0 block h-full w-full object-contain bg-[#f4f4f5] select-none"
                    draggable={false}
                  />
                </div>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-ink shadow-[0_0_6px_rgba(255,255,255,0.85)]"
                  style={{ left: `${splitPct}%` }}
                />
                <div className="absolute top-3 right-3 left-3 z-20 flex items-center justify-between gap-2 text-[11px] font-medium">
                  <span className="rounded bg-ink/85 px-2 py-0.5 text-white">Raw photo</span>
                  <input
                    type="range"
                    min={5}
                    max={95}
                    value={splitPct}
                    aria-label="Compare raw photo and straightened scan"
                    onChange={(e) => setSplitPct(Number(e.target.value))}
                    className="w-40 accent-ink"
                  />
                  <span className="rounded bg-white/95 px-2 py-0.5 text-ink shadow-xs">Straightened scan</span>
                </div>
              </>
            )}
            <svg viewBox={`0 0 1 ${a}`} className="absolute inset-0 h-full w-full overflow-visible" aria-label={`Values read on page ${p + 1}`} role="group">
              {lowHere.map((lb, idx) => {
                const pts = corners([p, lb[1], lb[2], lb[3], lb[4]], shape, usePhoto).map(([x, y]) => `${x},${y * a}`).join(" ");
                const onLow = hoverOcr?.p === p && hoverOcr.idx === idx;
                return (
                  <polygon
                    key={`ocr-${idx}`}
                    points={pts}
                    tabIndex={0}
                    role="img"
                    aria-label={`OCR uncertainty ${Math.round(lb[5] * 100)}%: ${lb[6]}`}
                    onMouseEnter={() => setHoverOcr({ p, idx, box: lb })}
                    onMouseLeave={() => setHoverOcr(null)}
                    onFocus={() => setHoverOcr({ p, idx, box: lb })}
                    onBlur={() => setHoverOcr(null)}
                    fill={onLow ? "rgba(124,58,237,0.22)" : "rgba(124,58,237,0.09)"}
                    stroke="#7c3aed"
                    strokeOpacity={onLow ? 1 : 0.85}
                    strokeWidth={onLow ? 2.2 : 1.4}
                    strokeDasharray="4 2"
                    vectorEffect="non-scaling-stroke"
                    className="cursor-help outline-none"
                    style={{ mixBlendMode: "multiply" }}
                  />
                );
              })}
              {here.map((k) => {
                const pts = corners(boxes.f[k]!, shape, usePhoto).map(([x, y]) => `${x},${y * a}`).join(" ");
                const on = sel === k;
                const isHover = hover === k;
                const bad = fail.has(k);
                const diff = v.diffs.includes(k);
                const stroke = on ? "#171717" : bad ? "#b42318" : diff ? "#7c3aed" : "#b45309";
                const fill = on || isHover
                  ? "rgba(253,230,138,0.42)"
                  : bad
                    ? "rgba(180,35,24,0.10)"
                    : diff
                      ? "rgba(124,58,237,0.10)"
                      : "transparent";
                return (
                  <polygon
                    key={k}
                    data-box={k}
                    points={pts}
                    role="button"
                    tabIndex={0}
                    aria-pressed={on}
                    aria-label={`${LABEL[k]}: ${showField(k, v.flat[k])}. Select it`}
                    onClick={() => onPick(k)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onPick(k);
                      }
                    }}
                    onMouseEnter={() => setHover(k)}
                    onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover(k)}
                    onBlur={() => setHover(null)}
                    fill={fill}
                    stroke={stroke}
                    strokeOpacity={on || isHover || bad || diff ? 1 : 0.6}
                    strokeWidth={on ? 2.5 : bad || isHover ? 2 : 1.15}
                    strokeDasharray={diff && !on && !bad ? "4 3" : undefined}
                    vectorEffect="non-scaling-stroke"
                    className="cursor-pointer outline-none"
                    style={{ mixBlendMode: "multiply" }}
                  />
                );
              })}
            </svg>
            {hover && here.includes(hover) && <Tip v={v} k={hover} boxes={boxes} usePhoto={usePhoto} bad={fail.has(hover)} />}
            {hoverOcr && hoverOcr.p === p && <OcrTip box={hoverOcr.box} shape={shape} usePhoto={usePhoto} />}
          </div>
        );
      })}
    </div>
  );
}

/** What was read, next to the outline being pointed at. */
function Tip({ v, k, boxes, usePhoto, bad }: { v: DocView; k: DocField; boxes: DocBoxes; usePhoto: boolean; bad: boolean }) {
  const b = boxes.f[k]!;
  const pts = corners(b, boxes.pg[b[0]], usePhoto);
  const left = Math.min(...pts.map((q) => q[0]));
  const bottom = Math.max(...pts.map((q) => q[1]));
  const right = left > 0.55;
  const edited = v.edited.includes(k);
  const diff = v.diffs.includes(k);
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-20 w-[240px] rounded-lg border border-[rgba(23,23,23,0.16)] bg-white p-2.5 text-[12px] leading-4 text-body shadow-[0_4px_16px_rgba(23,23,23,0.14)]"
      style={{ top: `calc(${bottom * 100}% + 6px)`, ...(right ? { right: `${(1 - Math.max(...pts.map((q) => q[0]))) * 100}%` } : { left: `${left * 100}%` }) }}
    >
      <div className="text-muted">{LABEL[k]}</div>
      <div className="mt-0.5 font-mono text-[12px] [overflow-wrap:anywhere] text-ink">{showField(k, v.flat[k])}</div>
      {edited && <div className="mt-1 text-muted">corrected by you, was {showField(k, v.base[k])}</div>}
      {diff && !edited && <div className="mt-1 text-[#c2410c]">model read {v.model[k] == null ? "nothing" : showField(k, v.model[k])}</div>}
      {bad && <div className="mt-1 text-[#b42318]">a check failed on this value</div>}
    </div>
  );
}

function OcrTip({ box, shape, usePhoto }: { box: OcrLowBox; shape: DocBoxes["pg"][number]; usePhoto: boolean }) {
  const [p, x1, y1, x2, y2, conf, text] = box;
  const pts = corners([p, x1, y1, x2, y2], shape, usePhoto);
  const left = Math.min(...pts.map((q) => q[0]));
  const bottom = Math.max(...pts.map((q) => q[1]));
  const right = left > 0.55;
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-20 w-[250px] rounded-lg border border-[#ddd6fe] bg-white p-2.5 text-[12px] leading-4 text-body shadow-[0_4px_16px_rgba(23,23,23,0.14)]"
      style={{ top: `calc(${bottom * 100}% + 6px)`, ...(right ? { right: `${(1 - Math.max(...pts.map((q) => q[0]))) * 100}%` } : { left: `${left * 100}%` }) }}
    >
      <div className="font-medium text-[#6d28d9]">Model risk · OCR {Math.round(conf * 100)}% conf</div>
      <div className="mt-0.5 font-mono text-[11px] [overflow-wrap:anywhere] text-ink">“{text}”</div>
      <div className="mt-1 text-[11px] text-muted">Low-confidence scan line from PaddleOCR</div>
    </div>
  );
}

/**
 * A cut-out of the page around one value, to compare with what was typed next to it.
 * The page image is scaled and moved inside a small window so only the value shows.
 */
export function FieldCrop({ id, boxes, k, maxW = 280, h = 34 }: { id: string; boxes: DocBoxes; k: DocField; maxW?: number; h?: number }) {
  const b = boxes.f[k];
  const [broken, setBroken] = useState(false);
  if (!b || broken) return null;
  const [p, x1, y1, x2, y2] = b;
  const a = boxes.pg[p].a;
  const padX = 0.014;
  const padY = 0.0045;
  const cx1 = Math.max(0, x1 - padX);
  const cx2 = Math.min(1, x2 + padX);
  const cy1 = Math.max(0, y1 - padY);
  const cy2 = Math.min(1, y2 + padY);
  const cw = cx2 - cx1;
  const ch = cy2 - cy1;
  const ratio = cw / (ch * a); // width / height in pixels
  const width = Math.min(maxW, h * ratio);
  const height = width / ratio;
  return (
    <span
      className="relative block overflow-hidden rounded-[4px] border border-[rgba(23,23,23,0.12)] bg-white"
      style={{ width, height }}
      title={`As printed on page ${p + 1}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a window onto the page image, positioned by hand */}
      <img
        src={pageSrc(id, p)}
        alt={`${LABEL[k]} as printed on page ${p + 1}`}
        onError={() => setBroken(true)}
        draggable={false}
        className="absolute block max-w-none select-none"
        style={{ width: `${100 / cw}%`, height: `${100 / ch}%`, left: `${(-cx1 / cw) * 100}%`, top: `${(-cy1 / ch) * 100}%`, filter: "contrast(1.16) brightness(1.04)" }}
      />
    </span>
  );
}
