"use client";

import { useEffect, useRef } from "react";
import type { DocField, DocView } from "@/lib/dataset";
import { fitWidth, pageSrc, qrOf, type DocBoxes } from "@/lib/doc-boxes";
import { failingFields } from "./DocPages";
import { StandardSheet } from "./StandardSheet";
import { useT } from "@/lib/i18n";

export type IntroStage = "photo" | "page" | "standard";
type P = [number, number];

/** Milliseconds on one timeline. A page that was never a photo starts at PAGE_IN. */
const T = {
  scan: [0, 800],
  dim: [250, 800],
  mark: [450, 950],
  warp: [950, 1900],
  outside: [950, 1450],
  outline: [1650, 1900],
  pageIn: [1850, 2100],
  boxes: 2050,
  boxStep: 35,
  standard: 2750,
  fly: 750,
  flyStep: 22,
  stageOut: [2750, 3250],
  sheetIn: [3050, 3500],
  chipsOut: [3400, 3600],
  done: 3650,
} as const;
const START_NO_PHOTO = 2000;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const prog = (t: number, [a, b]: readonly [number, number]) => clamp((t - a) / (b - a));
const inOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const out = (x: number) => 1 - (1 - x) ** 3;

/** The 3×3 projective mapping that sends four points onto four others (h8 = 1). */
function homography(src: P[], dst: P[]): number[] {
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, w] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -w * x, -w * y, w]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return [...A.map((row, i) => row[8] / row[i]), 1];
}
const matrix3d = (h: number[]) => `matrix3d(${h[0]},${h[3]},0,${h[6]},${h[1]},${h[4]},0,${h[7]},0,0,1,0,${h[2]},${h[5]},0,${h[8]})`;
function apply(H: number[], x: number, y: number): P {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}
const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function load(src: string) {
  const img = new Image();
  img.src = src;
  return img.decode();
}

/**
 * The opening of an invoice: the phone photo, the page found in it and pulled flat,
 * the values read lighting up, then each value flying to its place on the standard sheet.
 * Purely visual; a click or Escape skips it, and it ends on the standardized view.
 */
export function DocIntro({
  v,
  boxes,
  zoom,
  speed = 1,
  onStage,
  onDone,
}: {
  v: DocView;
  boxes: DocBoxes;
  zoom: number;
  /** 1 plays it at full length; higher is quicker, for invoices opened one after another. */
  speed?: number;
  onStage: (s: IntroStage) => void;
  onDone: () => void;
}) {
  const tr = useT();
  const id = v.rec.id;
  const shape = boxes.pg[0];
  const photo = shape.photo;
  const fail = failingFields(v);
  // What lights up on the first page and flies to the sheet: each value read, and the QR code when it is printed there.
  const qr = qrOf(id);
  const marks: Array<{ k: string; b: [number, number, number, number] }> = [
    ...(Object.keys(boxes.f) as DocField[]).filter((k) => v.base[k] != null && boxes.f[k]![0] === 0).map((k) => ({ k, b: boxes.f[k]!.slice(1) as [number, number, number, number] })),
    ...(qr && qr[0] === 0 ? [{ k: "qr", b: qr.slice(1) as [number, number, number, number] }] : []),
  ].sort((a, b) => a.b[1] - b.b[1]);

  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLImageElement>(null);
  const scan = useRef<HTMLDivElement>(null);
  const outline = useRef<SVGSVGElement>(null);
  const page = useRef<HTMLImageElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  const cb = useRef({ onStage, onDone });
  useEffect(() => {
    cb.current = { onStage, onDone };
  });

  useEffect(() => {
    let raf = 0;
    let dead = false;
    let ended = false;
    const finish = () => {
      if (ended) return;
      ended = true;
      cancelAnimationFrame(raf);
      cb.current.onDone();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && finish();
    window.addEventListener("keydown", key);
    const w = wrap.current;
    const host = chips.current!;
    w?.addEventListener("click", finish);
    cb.current.onStage(photo ? "photo" : "page");

    const srcs = [pageSrc(id, 0), ...(photo ? [pageSrc(id, 0, true)] : [])];
    const timeout = new Promise((_, no) => setTimeout(no, 4000));
    Promise.race([Promise.all(srcs.map(load)), timeout]).then(
      () => !dead && run(),
      () => !dead && finish(),
    );

    function run() {
      const st = stage.current!;
      const W = st.clientWidth;
      const Hs = W * shape.a;
      const sx = st.offsetLeft;
      const sy = st.offsetTop;

      // The photo, its page corners, and where they start (photo fitted in) and end (the page).
      let warpAt: (t: number) => string = () => "none";
      if (photo) {
        const Wp = W;
        const Hp = W * photo.a;
        const q: P[] = (
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ] as P[]
        ).map(([x, y]) => {
          const [u, s] = apply(photo.H, x, y);
          return [u * Wp, s * Hp];
        });
        const fit = Math.min(1, shape.a / photo.a) * 0.94;
        const ox = (W - Wp * fit) / 2;
        const oy = (Hs - Hp * fit) / 2;
        const q0 = q.map(([x, y]) => [ox + x * fit, oy + y * fit] as P);
        const q1: P[] = [
          [0, 0],
          [W, 0],
          [W, Hs],
          [0, Hs],
        ];
        warpAt = (t) =>
          matrix3d(
            homography(
              q,
              q.map((_, i) => lerp(q0[i], q1[i], t)),
            ),
          );
        layer.current!.style.width = `${Wp}px`;
        layer.current!.style.height = `${Hp}px`;
        layer.current!.style.transform = warpAt(0);
        layer.current!.style.opacity = "1";
      }

      // The outlines of the values read, as chips over the page that later fly to the sheet.
      const els = marks.map(({ k, b: [x1, y1, x2, y2] }) => {
        const el = document.createElement("div");
        const bad = fail.has(k as DocField);
        Object.assign(el.style, {
          position: "absolute",
          left: `${sx + (x1 - 0.004) * W}px`,
          top: `${sy + (y1 - 0.003) * Hs}px`,
          width: `${(x2 - x1 + 0.008) * W}px`,
          height: `${(y2 - y1 + 0.006) * Hs}px`,
          borderRadius: "3px",
          boxSizing: "border-box",
          border: `1.5px solid ${bad ? "#b42318" : "#b45309"}`,
          background: bad ? "rgba(254,228,226,0.75)" : "rgba(253,230,138,0.55)",
          mixBlendMode: "multiply",
          opacity: "0",
          transform: "scale(1.25)",
          transformOrigin: "center",
        });
        host.appendChild(el);
        return { k, el, bad };
      });

      const t0 = performance.now() - (photo ? 0 : START_NO_PHOTO) / speed;
      let said: IntroStage = photo ? "photo" : "page";
      let flown = false;
      const ORDER: IntroStage[] = ["photo", "page", "standard"];
      // Only ever moves forward, so a later frame cannot send the view back a step.
      const say = (s: IntroStage) => {
        if (ORDER.indexOf(s) > ORDER.indexOf(said)) cb.current.onStage((said = s));
      };

      const frame = (now: number) => {
        const t = (now - t0) * speed;
        if (photo) {
          layer.current!.style.transform = warpAt(inOut(prog(t, T.warp)));
          const sc = prog(t, T.scan);
          scan.current!.style.top = `${sc * 100}%`;
          scan.current!.style.opacity = String(sc > 0 && sc < 1 ? 1 : 0);
          base.current!.style.filter = `brightness(${1 - 0.45 * prog(t, T.dim)}) saturate(${1 - 0.5 * prog(t, T.dim)})`;
          base.current!.style.opacity = String(1 - prog(t, T.outside));
          const m = out(prog(t, T.mark));
          outline.current!.style.setProperty("--draw", String(1 - m));
          outline.current!.style.opacity = String(m * (1 - prog(t, T.outline)));
          page.current!.style.opacity = String(prog(t, T.pageIn));
        }
        if (t >= T.pageIn[0]) say("page");
        if (!flown) {
          els.forEach(({ el }, i) => {
            const b = out(clamp((t - T.boxes - i * T.boxStep) / 220));
            el.style.opacity = String(b);
            el.style.transform = `scale(${1.25 - 0.25 * b})`;
          });
        }
        if (t >= T.standard && !flown) {
          flown = true;
          say("standard");
          const wr = wrap.current!.getBoundingClientRect();
          els.forEach(({ k, el, bad }, i) => {
            const to = sheet.current!.querySelector(`[data-sheet="${k}"]`)?.getBoundingClientRect();
            el.style.transform = "none";
            el.style.opacity = "1";
            if (!to) return;
            el.animate(
              [
                { left: el.style.left, top: el.style.top, width: el.style.width, height: el.style.height },
                {
                  left: `${to.left - wr.left}px`,
                  top: `${to.top - wr.top}px`,
                  width: `${to.width}px`,
                  height: `${to.height}px`,
                  borderColor: bad ? "#b42318" : "rgba(180,83,9,0)",
                  background: bad ? "#fee4e2" : "#fde68a",
                },
              ],
              { duration: T.fly / speed, delay: (i * T.flyStep) / speed, easing: "cubic-bezier(0.77, 0, 0.175, 1)", fill: "forwards" },
            );
          });
        }
        if (t >= T.standard) {
          const o = inOut(prog(t, T.stageOut));
          stage.current!.style.opacity = String(1 - o);
          stage.current!.style.transform = `scale(${1 - 0.04 * o})`;
          stage.current!.style.filter = `blur(${o * 2}px)`;
          sheet.current!.style.opacity = String(inOut(prog(t, T.sheetIn)));
          host.style.opacity = String(1 - prog(t, T.chipsOut));
        }
        if (t >= T.done) return finish();
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }

    return () => {
      dead = true;
      ended = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", key);
      w?.removeEventListener("click", finish);
      host.replaceChildren();
    };
    // Plays once per mount (one invoice opening).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const quad = photo
    ? (
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ] as P[]
      ).map(([x, y]) => apply(photo.H, x, y))
    : [];

  return (
    <div ref={wrap} className="relative cursor-pointer" title={tr("Click to skip")}>
      {/* The sheet sits where it will stay, hidden until the values land on it. */}
      <div ref={sheet} aria-hidden="true" inert className="pointer-events-none absolute inset-x-0 top-0" style={{ opacity: 0 }}>
        <StandardSheet v={v} boxes={boxes} zoom={zoom} sel={null} onPick={() => {}} />
      </div>

      <div ref={stage} className="relative mx-auto origin-top" style={{ width: fitWidth(shape.a, zoom), aspectRatio: `1 / ${shape.a}` }}>
        {photo && (
          <div ref={layer} className="absolute top-0 left-0 origin-top-left will-change-transform" style={{ opacity: 0 }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- our own page route */}
            <img ref={base} src={pageSrc(id, 0, true)} alt="" draggable={false} className="absolute inset-0 block h-full w-full rounded-[2px] shadow-[0_8px_30px_rgba(23,23,23,0.18)] select-none" />
            {/* eslint-disable-next-line @next/next/no-img-element -- the page inside the photo, kept bright */}
            <img
              src={pageSrc(id, 0, true)}
              alt=""
              draggable={false}
              className="absolute inset-0 block h-full w-full select-none"
              style={{ clipPath: `polygon(${quad.map(([x, y]) => `${x * 100}% ${y * 100}%`).join(",")})` }}
            />
            <div
              ref={scan}
              className="pointer-events-none absolute inset-x-0 h-[18%] -translate-y-full opacity-0"
              style={{ background: "linear-gradient(to bottom, rgba(253,230,138,0), rgba(253,230,138,0.35) 85%, #f59e0b)" }}
            />
            <svg ref={outline} viewBox={`0 0 1 ${photo.a}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible opacity-0" style={{ ["--draw" as string]: 1 }}>
              <polygon
                points={quad.map(([x, y]) => `${x},${y * photo.a}`).join(" ")}
                fill="none"
                stroke="#f59e0b"
                strokeWidth={2.5}
                vectorEffect="non-scaling-stroke"
                pathLength={1}
                strokeDasharray="1"
                style={{ strokeDashoffset: "var(--draw)" }}
              />
              {quad.map(([x, y], i) => (
                <circle key={i} cx={x} cy={y * photo.a} r={0.012} fill="#fff" stroke="#f59e0b" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
              ))}
            </svg>
          </div>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element -- the straightened page, lined up with the flattened photo */}
        <img
          ref={page}
          src={pageSrc(id, 0)}
          alt=""
          draggable={false}
          className="absolute inset-0 block h-full w-full bg-white shadow-[0_1px_2px_rgba(23,23,23,0.08),0_8px_24px_rgba(23,23,23,0.10)] select-none"
          style={{ opacity: photo ? 0 : 1 }}
        />
      </div>

      <div ref={chips} aria-hidden="true" className="pointer-events-none absolute inset-0" />
    </div>
  );
}
