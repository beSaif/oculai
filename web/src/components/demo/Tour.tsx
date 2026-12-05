"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
import { chat } from "@/components/assistant/chat";
import { currentScreen, whenScreen } from "@/components/assistant/screen";
import { setPayDate } from "@/components/pay-plan/pay-dates";
import { planActions } from "@/components/pay-plan/store";
import { datasetActions, getDataset } from "@/lib/dataset-store";
import { START_EVENT, useDemoMode } from "@/lib/demo-mode";
import { getLocale, translate } from "@/lib/i18n";
import { routes } from "@/lib/routes";

/**
 * The demo: nine beats played on the live screens, shown only with a moving cursor and click
 * ripples. No highlight, no captions, no on-screen controls. It plays through on its own.
 * D starts (after Esc it picks up at the beat it stopped on) · → / Space next · ← back · Esc ends.
 * Order: the Inbox and the invoice beats, then the Overview, Vendors and the Pay plan.
 * Each beat sets up its own state, so jumping between beats is safe.
 */

/** A train invoice that shows the whole story: a phone photo, an unknown vendor, a Don't pay. */
const DEMO_ID = "doc-00aa7906af32";
const DEMO_SEARCH = "Auttomatisme";
/** Pause between two beats when the demo plays on by itself. */
const NEXT_PAUSE = 900;

type El = Element | null | undefined;
type Getter = () => El;
interface T {
  wait(ms: number): Promise<void>;
  /** Waits until the app is on this path (after a click that navigates, or by pushing it). */
  go(path: string): Promise<void>;
  /** Goes to a page the way a person would: the cursor clicks its link in the sidebar. */
  nav(path: string): Promise<void>;
  /** Moves the cursor onto an element (scrolling it into view) without clicking it. */
  point(g: Getter): Promise<void>;
  click(g: Getter): Promise<void>;
  type(g: Getter, text: string): Promise<void>;
  /** Scrolls the page to a position, eased, over a set time. */
  scroll(top: number, ms: number): Promise<void>;
  /** Press and hold a calendar card, carry it over the days, drop it on `to`. */
  drag(p: { card: HTMLElement; to: HTMLElement; via?: HTMLElement }): Promise<void>;
  until(cond: () => boolean, ms?: number): Promise<void>;
  hide(): void;
}
interface Step {
  run(t: T): Promise<void>;
}

const $ = (s: string, r: ParentNode = document) => r.querySelector(s);
const $$ = (s: string, r: ParentNode = document) => [...r.querySelectorAll(s)];
const txt = (el: El) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
/** English → the interface language, when a beat runs. */
const L = (en: string) => translate(getLocale(), en);
/** Matches an aria-label in English or in the interface language, whichever the screen renders. */
const aria = (en: string) => `:is([aria-label="${en}"],[aria-label="${L(en)}"])`;
/** The first element whose text starts with one of the labels, in English or translated. */
const byText = (sel: string, labels: string[]) => () => {
  const want = labels.flatMap((en) => [en, L(en)]);
  return $$(sel).find((b) => want.some((w) => txt(b).startsWith(w)));
};
const visible = (el: Element) => el.getClientRects().length > 0;

/* ---------- finders ---------- */
const oscar = () => $("aside[aria-label=Oscar]");
const risk = () => $(`main section${aria("Invoice risk score")}`);
/** The "MODEL" half of the expanded risk card: how sure the model is about what it read. */
const modelPart = () => {
  const r = risk();
  const h = r && $$("*", r).find((e) => e.children.length === 0 && /^MODEL\b/i.test(txt(e)));
  return h ? (h.closest("div:has(> * + *)") ?? h.parentElement) : null;
};
const decision = () => $("main section[aria-labelledby=ddec-h]");
const ppRow = (i: number) => $$("main .pp-list > li")[i];
/** A Pay invoice on the Overview calendar that can be dragged, and a free business day next to it. */
function dragPick(): { card: HTMLElement; to: HTMLElement; via?: HTMLElement } | null {
  const days = $$("main section[aria-labelledby=pp-c] .pp-day") as HTMLElement[];
  for (const card of $$("main section[aria-labelledby=pp-c] .pp-inv.is-movable") as HTMLElement[]) {
    const i = days.indexOf(card.closest(".pp-day") as HTMLElement);
    const free = (d?: HTMLElement) => d && !d.classList.contains("is-off") && !d.classList.contains("is-out") && !$(".pp-inv", d);
    const to = [days[i - 2], days[i - 1], days[i + 1]].find(free);
    if (to) return { card, to, via: days[i - 1] };
  }
  return null;
}

/* ---------- state the beats reset ---------- */
/** The invoice the Overview beat moved, put back on its due date before the beat runs again. */
let movedByDemo: string | null = null;

function closeOscar() {
  const b = oscar() && $(aria("Close Oscar"), oscar()!);
  (b as HTMLElement | null)?.click();
}
/** Whether Oscar is still answering: its Stop button or the three dots. */
const oscarBusy = () => !!oscar() && !!($(aria("Stop"), oscar()!) || $(aria("Working"), oscar()!));

/** Types into a React-controlled input or textarea the way a keyboard would. */
function setInput(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/** On the demo invoice, standardized sheet and field list, nothing open. */
async function onDemoInvoice(T: T) {
  closeOscar();
  await T.go(routes.invoice(DEMO_ID));
  await whenScreen(`invoice:${DEMO_ID}`);
  // Opening an invoice plays photo → straightened → standardized; let it finish.
  await T.until(() => !$("main div.cursor-pointer[title]"), 15000);
  currentScreen()?.handle?.({ document_view: "standard", panel: "fields" });
  const open = risk() && $("button[aria-expanded=true]", risk()!);
  (open as HTMLElement | null)?.click();
  await T.wait(250);
}

const STEPS: Step[] = [
  {
    // Inbox: the cursor takes the sidebar to it, then a quick scroll down the list and back.
    async run(T) {
      closeOscar();
      await T.nav(routes.inbox);
      const search = $(`main section${aria("Invoices")} input`) as HTMLInputElement | null;
      if (search?.value) setInput(search, "");
      const list = () => $(`main section${aria("Invoices")}`);
      await T.point(() => list() && $$("tbody tr", list()!)[6]);
      await T.wait(400);
      await T.scroll(Math.min(2600, document.documentElement.scrollHeight - innerHeight), 1300);
      await T.wait(300);
      await T.scroll(0, 900);
      await T.wait(500);
    },
  },
  {
    // Open one the checks stopped: Auttomatisme Perret SA. The phone photo is found and pulled flat,
    // the values read light up, then each flies to its place on the standardized sheet.
    async run(T) {
      closeOscar();
      await T.nav(routes.inbox);
      await T.type(() => $(`main section${aria("Invoices")} input`), DEMO_SEARCH);
      await T.wait(500);
      await T.click(() => $(`main a[href='/invoices/${DEMO_ID}']`));
      T.hide();
      await T.go(routes.invoice(DEMO_ID));
      await whenScreen(`invoice:${DEMO_ID}`);
      await T.wait(400);
      await T.until(() => !$("main div.cursor-pointer[title]"), 15000);
      await T.wait(1600);
    },
  },
  {
    // Confidence: the risk score opens on how sure the model is (OCR extraction, LLM reasoning).
    async run(T) {
      await onDemoInvoice(T);
      await T.point(risk);
      await T.wait(700);
      await T.click(() => risk() && $("button[aria-expanded]", risk()!));
      await T.wait(1400);
      await T.point(modelPart);
      await T.wait(2200);
    },
  },
  {
    // Fields: each one shows where it is printed. This UID is the one a check failed on.
    async run(T) {
      await onDemoInvoice(T);
      await T.point(() => $("main [role=tabpanel]"));
      await T.wait(1000);
      await T.click(() => $("main [role=tabpanel] [data-field='uid'] button"));
      await T.wait(2000);
    },
  },
  {
    // Ask Oscar: "Should I pay this?", then where the IBAN is printed.
    async run(T) {
      await onDemoInvoice(T);
      chat.reset();
      await T.click(() => $$("button[aria-keyshortcuts]:not([data-assistant])").find(visible));
      await T.until(() => !!oscar());
      await T.wait(800);
      await T.click(() => oscar() && byText("aside[aria-label=Oscar] button", ["Should I pay this?"])());
      await T.until(oscarBusy, 2000);
      await T.until(() => !oscarBusy(), 30000);
      await T.wait(2400);
      await T.type(() => oscar() && $("textarea", oscar()!), "Where is the IBAN on the page?");
      await T.click(() => oscar() && $(aria("Send"), oscar()!));
      await T.until(oscarBusy, 2000);
      await T.until(() => !oscarBusy(), 30000);
      await T.wait(600);
      await T.point(() => $("main [data-sheet='iban']") ?? $("main [role=tabpanel] [data-field='iban']"));
      await T.wait(2800);
    },
  },
  {
    // Checks against the company database. One fails, so the answer is Don't pay: Block & flag.
    async run(T) {
      if (getDataset().dec[DEMO_ID]) datasetActions.decide(DEMO_ID, null);
      await onDemoInvoice(T);
      await T.click(() => byText("main [role=tab]", ["Checks"])() ?? $$("main [role=tab]")[1]);
      await T.point(() => $("main [role=tabpanel]"));
      await T.wait(1800);
      await T.point(decision);
      await T.wait(1000);
      await T.click(() => decision() && byText("main section[aria-labelledby=ddec-h] button", ["Block & flag", "Block anyway", "Block"])());
      await T.wait(1200);
    },
  },
  {
    // Overview: every invoice on its due date. Press and hold a Pay invoice and drag it to the day to pay it.
    async run(T) {
      closeOscar();
      if (movedByDemo) setPayDate(movedByDemo, null);
      movedByDemo = null;
      await T.nav(routes.overview);
      await T.point(() => $("main section[aria-labelledby=pp-c]"));
      await T.wait(900);
      const p = dragPick();
      if (p) await T.drag(p);
      await T.wait(1400);
    },
  },
  {
    // Vendors: the vendor master every invoice is checked against, a record and its past payments.
    async run(T) {
      await T.nav(routes.vendors);
      await T.point(() => $("main section[aria-labelledby=vl-title]"));
      await T.wait(800);
      await T.click(() => $$("main section[aria-labelledby=vl-title] button[aria-label*=', V-']")[5]);
      await T.wait(1400);
      await T.click(() => $$(`main ${aria("Vendor record sections")} button`)[1]);
      await T.wait(1200);
    },
  },
  {
    // Pay plan: pay only what's due. What has to go out this week, and the cash that can wait.
    // Then Schedule on one of this week's.
    async run(T) {
      planActions.reset();
      await T.nav(routes.payPlan);
      for (const [g, ms] of [
        ["now", 2000],
        ["wait", 2400],
      ] as const) {
        await T.point(() => $(`main [data-fig=${g}]`));
        await T.wait(ms);
      }
      await T.click(() => ppRow(0) && $$("button", ppRow(0)).find((b) => txt(b) === L("Schedule")));
      await T.wait(1200);
      T.hide();
      await T.wait(1400);
    },
  },
];

const CANCEL = Symbol("cancel");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function ensureVisible(el: Element) {
  const r = el.getBoundingClientRect();
  if (r.top >= 70 && r.bottom <= innerHeight - 90) return;
  const tall = r.height > innerHeight - 200;
  el.scrollIntoView({ behavior: "smooth", block: tall ? "start" : "center" });
  await sleep(520);
}

export function Tour() {
  const enabled = useDemoMode();
  const router = useRouter();
  const pathname = usePathname();

  const active = useRef(false);
  const idx = useRef(-1);
  const finished = useRef(false);
  const token = useRef(0);
  const path = useRef(pathname);
  useEffect(() => {
    path.current = pathname;
  }, [pathname]);

  const rootRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);

  const stop = useCallback(() => {
    active.current = false;
    token.current++;
    cursorRef.current?.classList.remove("t-show");
    if (rootRef.current) rootRef.current.hidden = true;
  }, []);

  const makeT = useCallback(
    (tok: number): T => {
      const live = () => {
        if (tok !== token.current) throw CANCEL;
      };
      const find = async (g: Getter, ms = 5000) => {
        const t0 = Date.now();
        while (!g()?.isConnected && Date.now() - t0 < ms) {
          await sleep(100);
          live();
        }
        const el = g();
        return el && el.isConnected ? el : null;
      };
      const cursor = () => cursorRef.current!;
      const show = () => {
        const c = cursor();
        if (!c.classList.contains("t-show")) {
          // First appearance: from the middle of the screen.
          c.style.transition = "none";
          c.style.transform = `translate(${innerWidth / 2}px, ${innerHeight / 2}px)`;
          void c.offsetWidth;
          c.style.transition = "";
          c.classList.add("t-show");
        }
      };
      /** Moves the cursor onto the element; resolves with the point it went to. */
      const moveTo = async (g: Getter) => {
        let el = await find(g);
        if (!el) return null;
        await ensureVisible(el);
        live();
        el = (g()?.isConnected ? g() : el) as Element;
        const r = el.getBoundingClientRect();
        const p = { x: r.left + Math.min(r.width / 2, 60), y: r.top + Math.min(r.height / 2, 22) };
        show();
        cursor().style.transform = `translate(${p.x - 4}px, ${p.y - 3}px)`;
        await sleep(480);
        live();
        return { el, p };
      };
      const ripple = (p: { x: number; y: number }, hold = false) => {
        const ring = document.createElement("div");
        ring.className = "t-ring" + (hold ? " t-hold" : "");
        ring.style.left = p.x + "px";
        ring.style.top = p.y + "px";
        rootRef.current?.appendChild(ring);
        setTimeout(() => ring.remove(), hold ? 700 : 600);
      };
      const T: T = {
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
        async nav(p) {
          live();
          if (path.current === p) return T.go(p);
          await T.click(() => $$(`nav${aria("Main")} a[href='${p}']`).find(visible));
          await T.go(p);
        },
        async point(g) {
          live();
          await moveTo(g);
        },
        async click(g) {
          live();
          const m = await moveTo(g);
          if (!m) return;
          ripple(m.p);
          await sleep(140);
          live();
          ((g()?.isConnected ? g() : m.el) as HTMLElement).click();
          await sleep(220);
          live();
        },
        async type(g, text) {
          live();
          const m = await moveTo(g);
          if (!m) return;
          const el = m.el as HTMLInputElement | HTMLTextAreaElement;
          ripple(m.p);
          el.focus();
          setInput(el, "");
          for (let i = 1; i <= text.length; i++) {
            await sleep(60);
            live();
            setInput(el, text.slice(0, i));
          }
          await sleep(200);
          live();
        },
        async scroll(top, ms) {
          live();
          const from = window.scrollY;
          const t0 = performance.now();
          for (;;) {
            const k = Math.min(1, (performance.now() - t0) / ms);
            const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
            window.scrollTo(0, from + (top - from) * e);
            if (k >= 1) break;
            await sleep(16);
            live();
          }
        },
        async drag({ card, to, via }) {
          live();
          const cal = card.closest("section")!;
          const days = $$(".pp-day", cal) as HTMLElement[];
          const id = (card.getAttribute("href") ?? "").split("/").pop() ?? "";
          const day = to.dataset.day;
          const m = await moveTo(() => card);
          if (!m || !day) return;
          const p0 = m.p;
          ripple(p0, true);
          await sleep(380);
          live();
          // Lift: a copy follows the cursor, the days it can go to turn green.
          const r0 = card.getBoundingClientRect();
          const ghost = card.cloneNode(true) as HTMLElement;
          ghost.classList.add("t-ghost");
          Object.assign(ghost.style, { left: r0.left + "px", top: r0.top + "px", width: r0.width + "px" });
          rootRef.current?.appendChild(ghost);
          card.style.opacity = "0.35";
          cal.classList.add("is-dragging");
          days.forEach((d) => d.classList.add(d.classList.contains("is-off") ? "no-drop" : "can-drop"));
          const carry = async (cell: HTMLElement) => {
            days.forEach((d) => d.classList.toggle("is-over", d === cell));
            const r = cell.getBoundingClientRect();
            const p = { x: r.left + Math.min(r.width / 2, 60), y: r.top + Math.min(r.height / 2, 22) };
            cursor().style.transform = `translate(${p.x - 4}px, ${p.y - 3}px)`;
            ghost.style.transform = `translate(${p.x - p0.x}px, ${p.y - p0.y}px) rotate(-2deg)`;
            await sleep(620);
            live();
          };
          try {
            await sleep(200);
            live();
            if (via && via !== to) await carry(via);
            await carry(to);
            await sleep(250);
            live();
          } finally {
            ghost.remove();
            card.style.opacity = "";
            cal.classList.remove("is-dragging");
            days.forEach((d) => d.classList.remove("can-drop", "no-drop", "is-over"));
          }
          // Drop: the invoice gets its pay day; the card lands there and keeps its due date.
          setPayDate(id, day);
          movedByDemo = id;
        },
        async until(cond, ms = 8000) {
          const t0 = Date.now();
          while (!cond() && Date.now() - t0 < ms) {
            await sleep(120);
            live();
          }
        },
        hide() {
          live();
          cursor().classList.remove("t-show");
        },
      };
      return T;
    },
    [router],
  );

  const goStep = useCallback(
    async (i: number) => {
      if (!active.current) return;
      if (i >= STEPS.length) {
        finished.current = true;
        return stop();
      }
      i = Math.max(0, i);
      finished.current = false;
      idx.current = i;
      const tok = ++token.current;
      try {
        await STEPS[i].run(makeT(tok));
      } catch (e) {
        if (e === CANCEL) return;
        console.error(e);
      }
      // Plays on by itself: a short pause, then the next beat.
      await sleep(NEXT_PAUSE);
      if (active.current && tok === token.current) void goStep(i + 1);
    },
    [makeT, stop],
  );

  const start = useCallback(
    (i: number) => {
      // The story is told on the train set, where the right answers are known.
      if (getDataset().source !== "train") datasetActions.setSource("train");
      active.current = true;
      if (rootRef.current) rootRef.current.hidden = false;
      void goStep(i);
    },
    [goStep],
  );
  /** Where D picks up: the beat Esc stopped on, or the start once the demo has run to the end. */
  const resumeAt = () => (finished.current || idx.current < 0 ? 0 : idx.current);

  // Started from Settings.
  useEffect(() => {
    const on = (e: Event) => start(Number((e as CustomEvent).detail) || 0);
    window.addEventListener(START_EVENT, on);
    return () => window.removeEventListener(START_EVENT, on);
  }, [start]);

  // Keys: D starts while demo mode is on; arrows, Space and Esc drive a running demo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable;
      if (!active.current) {
        if (enabled && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "d" || e.key === "D")) {
          e.preventDefault();
          start(resumeAt());
        }
        return;
      }
      if (["ArrowRight", "PageDown", " ", "Enter"].includes(e.key) && !typing) {
        e.preventDefault();
        void goStep(idx.current + 1);
      } else if (["ArrowLeft", "PageUp"].includes(e.key) && !typing) {
        e.preventDefault();
        void goStep(idx.current - 1);
      } else if (e.key === "Escape") {
        e.preventDefault();
        stop();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [enabled, goStep, start, stop]);

  return (
    <>
      <style>{CSS}</style>
      <div id="tour" ref={rootRef} hidden aria-hidden="true">
        <div ref={cursorRef} className="t-cursor">
          <svg width="26" height="26" viewBox="0 0 26 26">
            <path d="M4 2.5v18.2l5-4.6 3.4 7.6 3.3-1.5-3.3-7.4 6.9-.4z" fill="#171717" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
        </div>
      </div>
    </>
  );
}

const CSS = `
#tour { position: fixed; inset: 0; z-index: 80; pointer-events: none; }
#tour[hidden] { display: none; }
#tour .t-cursor { position: fixed; left: 0; top: 0; width: 26px; height: 26px; opacity: 0; transform: translate(-100px,-100px); transition: transform 450ms cubic-bezier(0.45,0,0.2,1), opacity 200ms; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3)); }
#tour .t-cursor.t-show { opacity: 1; }
#tour .t-cursor svg { display: block; }
#tour .t-ring { position: fixed; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%; border: 2.5px solid #171717; background: rgba(253,230,138,0.45); animation: t-ring 520ms cubic-bezier(0.22,1,0.36,1) forwards; }
#tour .t-ring.t-hold { animation-duration: 700ms; }
#tour .t-ghost { position: fixed; z-index: 1; margin: 0; box-sizing: border-box; box-shadow: 0 10px 24px rgba(23,23,23,0.22); transition: transform 600ms cubic-bezier(0.45,0,0.2,1); }
@keyframes t-ring { from { transform: scale(0.3); opacity: 1; } to { transform: scale(1.25); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { #tour .t-cursor { transition: none; } #tour .t-ring { animation: none; } }
`;
