"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { whenScreen } from "@/components/assistant/screen";
import { datasetActions, getDataset } from "@/lib/dataset-store";
import { START_EVENT, useDemoMode } from "@/lib/demo-mode";
import { getLocale, translate, useT, type Vars } from "@/lib/i18n";
import { routes } from "@/lib/routes";

/**
 * The guided demo: chapters of short beats played on the real screens. A spotlight dims everything
 * but what a beat is about, a caption says it in one line, and a cursor clicks what a person would.
 * → / Space next · ← back · Esc ends · D (or the button) starts, while demo mode is on in Settings.
 * Each beat sets up its own state, so jumping between beats is safe.
 */

/** A train invoice that shows the whole story: a phone photo, an unknown vendor, a Don't pay. */
const DEMO_ID = "doc-00aa7906af32";
const DEMO_SEARCH = "Auttomatisme";

const CH = ["Inbox", "Invoice", "Vendors", "Accuracy", "Audit log"];

type Getter = () => Element | null | undefined | (Element | null | undefined)[];
interface T {
  wait(ms: number): Promise<void>;
  go(path: string): Promise<void>;
  spot(g: Getter, o?: { scroll?: boolean }): Promise<void>;
  say(html: string): void;
  click(g: () => Element | null | undefined): Promise<void>;
  type(g: () => Element | null | undefined, text: string): Promise<void>;
}
interface Step {
  ch: number;
  title: string;
  run(t: T): Promise<void>;
}

const $ = (s: string) => document.querySelector(s);
const $$ = (s: string) => [...document.querySelectorAll(s)];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
/** English → the interface language, when a beat runs. */
const L = (en: string, vars?: Vars) => translate(getLocale(), en, vars);
/** Matches an aria-label in English or in the interface language, whichever the screen renders. */
const aria = (en: string) => `:is([aria-label="${en}"],[aria-label="${L(en)}"])`;
/** The first element whose text is (or, with `prefix`, starts with) one of the labels, in English or translated. */
const byText =
  (sel: string, labels: string[], prefix = false) =>
  () => {
    const want = labels.flatMap((en) => [en, L(en)]);
    return $$(sel).find((b) => want.some((w) => (prefix ? txt(b).startsWith(w) : txt(b) === w)));
  };
/** Sets the open demo invoice's views once its screen is on. */
/** A "Show the document as" button by its label, else by its place (Photo, Straightened, Standardized on a photo invoice). */
const docView = (en: string, i: number) => () => {
  const sel = `main ${aria("Show the document as")} button`;
  return byText(sel, [en])() ?? $$(sel)[i];
};
const onInvoice = async (cmd: Record<string, unknown>) => (await whenScreen(`invoice:${DEMO_ID}`))?.handle?.(cmd);

const STEPS: Step[] = [
  {
    ch: 0,
    title: "Every invoice",
    async run(T) {
      await T.go(routes.inbox);
      await T.spot(() => $(`main section${aria("Invoices")}`));
      T.say(L("One <mark>inbox</mark> for all {n} invoices, with views for <mark>Pay</mark> and <mark>Don’t pay</mark>.", { n: getDataset().source === "train" ? 400 : 200 }));
      await T.wait(1400);
      await T.click(() => $$(`main ${aria("Saved views")} button`)[2]);
      await T.wait(1300);
      await T.click(() => $$(`main ${aria("Saved views")} button`)[0]);
    },
  },
  {
    ch: 1,
    title: "The original",
    async run(T) {
      await T.go(routes.inbox);
      const search = () => $(`main section${aria("Invoices")} input`);
      await T.spot(search);
      T.say(L("Open one the checks stopped: <mark>Auttomatisme Perret SA</mark>."));
      await T.type(search, DEMO_SEARCH);
      await T.wait(500);
      const link = () => $(`main a[href='/invoices/${DEMO_ID}']`);
      await T.spot(() => link()?.closest("tr") ?? link());
      await T.wait(600);
      await T.click(link);
      await T.go(routes.invoice(DEMO_ID));
      await onInvoice({ document_view: "page", panel: "fields" });
      await T.spot(() => $(`main section${aria("Document")}`));
      T.say(L("It came in as a <mark>phone photo</mark>. Here it is straightened, every value that was read <mark>outlined</mark>."));
      await T.wait(2000);
      await T.click(docView("Photo", 0));
      T.say(L("The photo as it was taken, for comparison."));
      await T.wait(1600);
      await T.click(docView("Straightened", 1));
    },
  },
  {
    ch: 1,
    title: "Standardized",
    async run(T) {
      await T.go(routes.invoice(DEMO_ID));
      await onInvoice({ document_view: "page", panel: "fields" });
      await T.click(docView("Standardized", 2));
      await T.spot(() => $(`main article${aria("Standardized invoice")}`));
      T.say(L('Any layout, any language, redrawn as the <mark>same sheet</mark>. A gap or a <span class="t-red">failed check</span> stands out at once.'));
      await T.wait(2600);
    },
  },
  {
    ch: 1,
    title: "Fields",
    async run(T) {
      await T.go(routes.invoice(DEMO_ID));
      await onInvoice({ document_view: "standard", panel: "fields" });
      await T.spot(() => $("main [role=tabpanel]"));
      T.say(L("The extracted fields, laid out the same way for <mark>every invoice</mark>."));
      await T.wait(1600);
      await T.click(() => $("main [role=tabpanel] [data-field='uid'] button"));
      await T.spot(() => [$("main [data-sheet='uid']"), $("main [role=tabpanel] [data-field='uid']")]);
      T.say(L('Each field shows <mark>where it is printed</mark>. This <span class="t-red">UID</span> is the one a check failed on.'));
      await T.wait(2200);
    },
  },
  {
    ch: 1,
    title: "Checks",
    async run(T) {
      datasetActions.decide(DEMO_ID, null);
      await T.go(routes.invoice(DEMO_ID));
      await onInvoice({ document_view: "standard", panel: "fields" });
      await T.click(() => byText("main [role=tab]", ["Checks"], true)() ?? $$("main [role=tab]")[1]);
      await T.spot(() => $("main [role=tabpanel]"));
      T.say(L('Six checks against the <mark>company database</mark>. One fails: <span class="t-red">no vendor has this UID</span>.'));
      await T.wait(2400);
      const decision = () => $("main section[aria-labelledby=ddec-h]");
      await T.spot(decision);
      T.say(L('So the answer is <span class="t-red">Don’t pay</span>, with the reason a person can check.'));
      await T.wait(1600);
      await T.click(byText("main section[aria-labelledby=ddec-h] button", ["Block & flag", "Block anyway", "Block"], true));
      await T.spot(decision, { scroll: false });
      T.say(L('<span class="t-red">Blocked</span>, flagged and logged.'));
    },
  },
  {
    ch: 2,
    title: "Vendors",
    async run(T) {
      await T.go(routes.vendors);
      await T.spot(() => $("main section[aria-labelledby=vl-title]"));
      T.say(L("The <mark>vendor master</mark>: every supplier with its UID and IBAN, the record each invoice is checked against."));
      await T.wait(2000);
    },
  },
  {
    ch: 3,
    title: "Accuracy",
    async run(T) {
      await T.go(routes.accuracy);
      await T.spot(() => $("main section[aria-labelledby=cm-h]") ?? $("main"));
      T.say(L("On the train set the right answer is known, so every decision is <mark>scored</mark>."));
      await T.wait(2000);
    },
  },
  {
    ch: 4,
    title: "Audit log",
    async run(T) {
      await T.go(routes.audit);
      await T.spot(() => $(`main section${aria("Entries")}`));
      T.say(L("Every correction and every decision lands in the <mark>audit log</mark>, with who and when."));
    },
  },
];

const CANCEL = Symbol("cancel");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Box = { x: number; y: number; w: number; h: number };

/** The element's box, clipped by every scrolling ancestor and the viewport. */
function boxOf(el: Element): Box | null {
  const r = el.getBoundingClientRect();
  let b = { l: r.left, t: r.top, r: r.right, b: r.bottom };
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (/(auto|scroll|hidden)/.test(cs.overflowY + cs.overflowX)) {
      const pr = p.getBoundingClientRect();
      b = { l: Math.max(b.l, pr.left), t: Math.max(b.t, pr.top), r: Math.min(b.r, pr.right), b: Math.min(b.b, pr.bottom) };
    }
  }
  b = { l: Math.max(b.l, -20), t: Math.max(b.t, -20), r: Math.min(b.r, innerWidth + 20), b: Math.min(b.b, innerHeight + 20) };
  if (b.r - b.l < 2 || b.b - b.t < 2) return null;
  const pad = 6;
  return { x: b.l - pad, y: b.t - pad, w: b.r - b.l + pad * 2, h: b.b - b.t + pad * 2 };
}
const resolve = (g: Getter | null): Element[] => {
  if (!g) return [];
  const v = g();
  return (Array.isArray(v) ? v : [v]).filter((e): e is Element => !!e && e.isConnected);
};

async function ensureVisible(el: Element) {
  const r = el.getBoundingClientRect();
  if (r.top >= 70 && r.bottom <= innerHeight - 90) return;
  const tall = r.height > innerHeight - 200;
  el.scrollIntoView({ behavior: "smooth", block: tall ? "start" : "center" });
  await sleep(520);
}

/** Types into a React-controlled input the way a keyboard would. */
function setInput(el: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

export function Tour() {
  const t = useT();
  const enabled = useDemoMode();
  const router = useRouter();
  const pathname = usePathname();
  const [active, setActive] = useState(false);
  const [idx, setIdx] = useState(0);
  const [html, setHtml] = useState("");
  const [swap, setSwap] = useState(0);

  const token = useRef(0);
  const spot = useRef<Getter | null>(null);
  const cur = useRef<Box[]>([]);
  const path = useRef(pathname);
  useEffect(() => {
    path.current = pathname;
  }, [pathname]);

  const holesRef = useRef<SVGGElement>(null);
  const ringsRef = useRef<HTMLDivElement>(null);
  const capRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const stop = useCallback(() => {
    token.current++;
    spot.current = null;
    cursorRef.current?.classList.remove("t-show");
    setActive(false);
  }, []);

  const makeT = useCallback(
    (tok: number): T => {
      const live = () => {
        if (tok !== token.current) throw CANCEL;
      };
      const find = async (g: Getter, ms = 5000) => {
        const t0 = Date.now();
        while (!resolve(g).length && Date.now() - t0 < ms) {
          await sleep(100);
          live();
        }
        return resolve(g);
      };
      return {
        async wait(ms) {
          await sleep(ms);
          live();
        },
        async go(p) {
          live();
          if (path.current !== p) router.push(p);
          const t0 = Date.now();
          while (path.current !== p && Date.now() - t0 < 8000) {
            await sleep(100);
            live();
          }
          await sleep(350);
          live();
        },
        async spot(g, { scroll = true } = {}) {
          live();
          const els = await find(g);
          live();
          spot.current = g;
          if (scroll && els[0]) {
            await ensureVisible(els[0]);
            live();
          }
        },
        say(h) {
          live();
          setHtml(h);
          setSwap((n) => n + 1);
        },
        async click(g) {
          live();
          let el = (await find(g as Getter))[0];
          if (!el) return;
          await ensureVisible(el);
          live();
          el = resolve(g as Getter)[0] ?? el;
          const r = el.getBoundingClientRect();
          const x = r.left + Math.min(r.width / 2, 60);
          const y = r.top + r.height / 2;
          const c = cursorRef.current!;
          c.classList.add("t-show");
          c.style.transform = `translate(${x - 4}px, ${y - 3}px)`;
          await sleep(480);
          live();
          const ring = document.createElement("div");
          ring.className = "t-ring";
          ring.style.left = x + "px";
          ring.style.top = y + "px";
          rootRef.current?.appendChild(ring);
          setTimeout(() => ring.remove(), 600);
          await sleep(140);
          live();
          ((resolve(g as Getter)[0] ?? el) as HTMLElement).click();
          await sleep(220);
          live();
        },
        async type(g, text) {
          live();
          const el = (await find(g as Getter))[0] as HTMLInputElement | undefined;
          if (!el) return;
          await ensureVisible(el);
          el.focus();
          setInput(el, "");
          for (let i = 1; i <= text.length; i++) {
            await sleep(70);
            live();
            setInput(el, text.slice(0, i));
          }
        },
      };
    },
    [router],
  );

  const goStep = useCallback(
    async (i: number) => {
      if (i >= STEPS.length) return stop();
      i = Math.max(0, i);
      const tok = ++token.current;
      setIdx(i);
      setHtml("");
      try {
        await STEPS[i].run(makeT(tok));
      } catch (e) {
        if (e !== CANCEL) console.error(e);
      }
    },
    [makeT, stop],
  );

  const start = useCallback(
    (i = 0) => {
      // The story is told on the train set, where the right answers are known.
      if (getDataset().source !== "train") datasetActions.setSource("train");
      cur.current = [];
      setActive(true);
      void goStep(i);
    },
    [goStep],
  );

  // Started from Settings.
  useEffect(() => {
    const on = (e: Event) => start(Number((e as CustomEvent).detail) || 0);
    window.addEventListener(START_EVENT, on);
    return () => window.removeEventListener(START_EVENT, on);
  }, [start]);

  // Keys: D starts while demo mode is on; arrows, Space and Esc drive a running tour.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable;
      if (!active) {
        if (enabled && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "d" || e.key === "D")) start(0);
        return;
      }
      if (["ArrowRight", "PageDown", " ", "Enter"].includes(e.key) && !typing) {
        e.preventDefault();
        void goStep(idx + 1);
      } else if (["ArrowLeft", "PageUp"].includes(e.key)) {
        e.preventDefault();
        void goStep(idx - 1);
      } else if (e.key === "Escape") {
        e.preventDefault();
        stop();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, enabled, idx, goStep, start, stop]);

  // The spotlight follows its targets every frame, easing towards them.
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let last = 0;
    const NS = "http://www.w3.org/2000/svg";
    const frame = (now: number) => {
      const dt = Math.min(200, Math.max(0, now - (last || now - 16)));
      last = now;
      const k = 1 - Math.exp(-dt / 70);
      const tgt = resolve(spot.current).map(boxOf).filter((b): b is Box => !!b);
      const c = cur.current;
      while (c.length < tgt.length) c.push({ ...(c[c.length - 1] ?? { x: innerWidth / 2, y: innerHeight / 2, w: 0, h: 0 }) });
      c.length = tgt.length;
      c.forEach((b, i) => {
        for (const p of ["x", "y", "w", "h"] as const) b[p] += (tgt[i][p] - b[p]) * k;
      });
      const holes = holesRef.current!;
      const rings = ringsRef.current!;
      while (holes.children.length < c.length) {
        const r = document.createElementNS(NS, "rect");
        r.setAttribute("rx", "10");
        r.setAttribute("fill", "#000");
        holes.appendChild(r);
        rings.appendChild(Object.assign(document.createElement("div"), { className: "t-ringbox" }));
      }
      [...holes.children].forEach((r, i) => {
        const b = c[i];
        const ring = rings.children[i] as HTMLElement;
        (r as SVGRectElement).style.display = b ? "" : "none";
        ring.style.display = b ? "" : "none";
        if (!b) return;
        r.setAttribute("x", String(b.x));
        r.setAttribute("y", String(b.y));
        r.setAttribute("width", String(Math.max(0, b.w)));
        r.setAttribute("height", String(Math.max(0, b.h)));
        Object.assign(ring.style, { left: b.x + "px", top: b.y + "px", width: Math.max(0, b.w) + "px", height: Math.max(0, b.h) + "px" });
      });
      placeCaption(capRef.current!, tgt);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [active]);

  const s = STEPS[idx];
  return (
    <>
      <style>{CSS}</style>
      {enabled && !active && (
        <button type="button" className="t-launch" onClick={() => start(0)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <path d="M8 5.5v13l10.5-6.5z" />
          </svg>
          {t("Guided demo")} <kbd>D</kbd>
        </button>
      )}
      <div id="tour" ref={rootRef} hidden={!active}>
        <svg className="t-dim" width="100%" height="100%">
          <defs>
            <mask id="t-mask">
              <rect x="0" y="0" width="100%" height="100%" fill="#fff" />
              <g ref={holesRef} />
            </mask>
          </defs>
          <rect x="0" y="0" width="100%" height="100%" fill="rgba(23,23,23,0.52)" mask="url(#t-mask)" />
        </svg>
        <div ref={ringsRef} />
        <div ref={capRef} className="t-cap" role="status" aria-live="polite">
          <div className="t-eyebrow">
            <b>{s.ch + 1}</b>
            <span>{t(CH[s.ch])}</span>
            {CH[s.ch] !== s.title ? ` · ${t(s.title)}` : ""}
          </div>
          <p key={swap} className="t-text t-swap" dangerouslySetInnerHTML={{ __html: html }} />
        </div>
        <div ref={cursorRef} className="t-cursor">
          <svg width="26" height="26" viewBox="0 0 26 26">
            <path d="M4 2.5v18.2l5-4.6 3.4 7.6 3.3-1.5-3.3-7.4 6.9-.4z" fill="#171717" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
        </div>
        <nav className="t-ctrl" aria-label={t("Guided demo")}>
          <div className="t-chs">
            {CH.map((c, i) => (
              <button key={c} type="button" aria-current={s.ch === i ? "step" : undefined} onClick={() => void goStep(STEPS.findIndex((x) => x.ch === i))}>
                <i>{i + 1}</i>
                <span>{t(c)}</span>
              </button>
            ))}
          </div>
          <span className="t-sep" />
          <button type="button" className="t-ib" aria-label={t("Previous step")} disabled={idx === 0} onClick={() => void goStep(idx - 1)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m15 6-6 6 6 6" />
            </svg>
          </button>
          <span className="t-n">
            {idx + 1}/{STEPS.length}
          </span>
          <button type="button" className="t-ib t-next" aria-label={t("Next step")} onClick={() => void goStep(idx + 1)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
          <button type="button" className="t-ib" aria-label={t("End the demo")} onClick={stop}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
          <div className="t-bar">
            <i style={{ width: `${((idx + 1) / STEPS.length) * 100}%` }} />
          </div>
        </nav>
      </div>
    </>
  );
}

/** Puts the caption next to the spotlight without covering it, else in a free corner. */
function placeCaption(cap: HTMLElement, holes: Box[]) {
  const vw = innerWidth;
  const vh = innerHeight;
  const bottomSafe = vh - 76;
  const W0 = Math.min(440, vw - 32);
  const gap = 16;
  const H = cap.offsetHeight;
  const hit = (x: number, y: number, w: number) => holes.some((h) => x < h.x + h.w + 6 && x + w > h.x - 6 && y < h.y + h.h + 6 && y + H > h.y - 6);
  const ok = (x: number, y: number, w: number) => x >= 12 && y >= 12 && x + w <= vw - 12 && y + H <= bottomSafe && !hit(x, y, w);
  const clampX = (x: number, w: number) => Math.min(Math.max(12, x), vw - w - 12);
  const clampY = (y: number) => Math.min(Math.max(12, y), bottomSafe - H);
  const c: [number, number, number][] = [];
  if (holes.length) {
    const u = holes.reduce((a, h) => ({ x: Math.min(a.x, h.x), y: Math.min(a.y, h.y), r: Math.max(a.r, h.x + h.w), b: Math.max(a.b, h.y + h.h) }), { x: 1e9, y: 1e9, r: -1e9, b: -1e9 });
    c.push([clampX(u.x, W0), u.b + gap, W0], [clampX(u.x, W0), u.y - gap - H, W0]);
    const wR = Math.min(W0, vw - 12 - (u.r + gap));
    if (wR >= 280) c.push([u.r + gap, clampY(u.y), wR]);
    const wL = Math.min(W0, u.x - gap - 12);
    if (wL >= 280) c.push([u.x - gap - wL, clampY(u.y), wL]);
  }
  c.push([vw - W0 - 24, bottomSafe - H - 8, W0], [24 + (vw > 900 ? 232 : 0), bottomSafe - H - 8, W0], [vw - W0 - 24, 24, W0]);
  const [x, y, w] = c.find(([x, y, w]) => ok(x, y, w)) ?? [Math.round((vw - W0) / 2), bottomSafe - H - 8, W0];
  cap.style.width = w + "px";
  cap.style.left = x + "px";
  cap.style.top = y + "px";
}

const CSS = `
.t-launch { position: fixed; left: calc(var(--rail, 232px) + 20px); bottom: 20px; z-index: 45; display: inline-flex; align-items: center; gap: 8px; height: 44px; padding: 0 18px 0 14px; border: 0; border-radius: 999px; background: #171717; color: #fff; font: 500 14px/1 inherit; font-family: inherit; box-shadow: 0 8px 24px rgba(23,23,23,0.22); cursor: pointer; }
.t-launch:hover { background: #2a2a2a; }
.t-launch kbd { font: 500 11px/1 var(--font-plex-mono, monospace); padding: 3px 6px; border-radius: 5px; background: rgba(255,255,255,0.14); }
@media (max-width: 900px) { .t-launch { left: 16px; } }
#tour { position: fixed; inset: 0; z-index: 80; pointer-events: none; }
#tour[hidden] { display: none; }
#tour .t-dim { position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none; }
#tour .t-ringbox { position: fixed; border-radius: 10px; box-shadow: 0 0 0 2px #171717, 0 0 0 6px rgba(253,230,138,0.85); pointer-events: none; }
#tour .t-cap { position: fixed; left: 0; top: 0; width: min(440px, calc(100vw - 32px)); padding: 16px 18px; background: #fff; color: #171717; border-radius: 12px; box-shadow: 0 1px 2px rgba(23,23,23,0.08), 0 12px 32px rgba(23,23,23,0.18); transition: left 380ms cubic-bezier(0.22,1,0.36,1), top 380ms cubic-bezier(0.22,1,0.36,1); }
#tour .t-eyebrow { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 12px; line-height: 16px; color: #525252; }
#tour .t-eyebrow b { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 6px; background: #171717; color: #fff; font-weight: 500; font-size: 11px; }
#tour .t-eyebrow span { font-weight: 500; color: #171717; }
#tour .t-text { margin: 0; min-height: 25px; font-size: 17px; line-height: 25px; font-weight: 500; letter-spacing: -0.005em; text-wrap: pretty; }
#tour .t-swap { animation: t-swap 320ms cubic-bezier(0.22,1,0.36,1) both; }
#tour .t-text mark { background: linear-gradient(transparent 12%, #fde68a 12%, #fde68a 88%, transparent 88%); color: inherit; padding: 0 2px; border-radius: 2px; }
#tour .t-text .t-red { color: #b42318; }
#tour .t-ctrl { position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%); display: flex; align-items: center; gap: 4px; padding: 6px; background: #171717; color: #fff; border-radius: 14px; box-shadow: 0 12px 32px rgba(23,23,23,0.28); pointer-events: auto; }
#tour .t-chs { display: flex; gap: 2px; }
#tour .t-chs button { height: 34px; padding: 0 12px; border: 0; border-radius: 9px; background: transparent; color: rgba(255,255,255,0.55); font: 500 13px/1 inherit; font-family: inherit; cursor: pointer; }
#tour .t-chs button:hover { color: #fff; background: rgba(255,255,255,0.08); }
#tour .t-chs button[aria-current="step"] { background: #fff; color: #171717; }
#tour .t-chs button i { font-style: normal; font: 500 11px/1 var(--font-plex-mono, monospace); margin-right: 6px; opacity: 0.6; }
#tour .t-sep { width: 1px; height: 22px; margin: 0 4px; background: rgba(255,255,255,0.16); }
#tour .t-n { min-width: 46px; text-align: center; font: 500 12px/1 var(--font-plex-mono, monospace); color: rgba(255,255,255,0.7); }
#tour .t-ib { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border: 0; border-radius: 9px; background: transparent; color: #fff; cursor: pointer; }
#tour .t-ib:hover { background: rgba(255,255,255,0.12); }
#tour .t-ib:disabled { opacity: 0.35; cursor: default; }
#tour .t-next { background: #fff; color: #171717; }
#tour .t-next:hover { background: #e5e5e5; }
#tour .t-ctrl button:focus-visible { outline: 2px solid #fde68a; outline-offset: 1px; }
#tour .t-bar { position: absolute; left: 10px; right: 10px; bottom: 2px; height: 2px; border-radius: 2px; background: rgba(255,255,255,0.12); overflow: hidden; }
#tour .t-bar i { display: block; height: 100%; background: #fde68a; transition: width 400ms cubic-bezier(0.22,1,0.36,1); }
#tour .t-cursor { position: fixed; left: 0; top: 0; width: 26px; height: 26px; opacity: 0; transform: translate(-100px,-100px); transition: transform 450ms cubic-bezier(0.45,0,0.2,1), opacity 200ms; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.25)); }
#tour .t-cursor.t-show { opacity: 1; }
#tour .t-ring { position: fixed; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%; border: 2.5px solid #171717; background: rgba(253,230,138,0.45); animation: t-ring 520ms cubic-bezier(0.22,1,0.36,1) both; }
@keyframes t-swap { from { opacity: 0; transform: translateY(4px); } }
@keyframes t-ring { from { transform: scale(0.3); opacity: 1; } to { transform: scale(1.25); opacity: 0; } }
@media (max-width: 900px) { #tour .t-chs button span { display: none; } #tour .t-chs button i { margin: 0; opacity: 1; } #tour .t-text { font-size: 15px; line-height: 22px; } }
@media (prefers-reduced-motion: reduce) { #tour .t-cap, #tour .t-cursor, #tour .t-bar i { transition: none; } #tour .t-swap, #tour .t-ring { animation: none; } }
`;
