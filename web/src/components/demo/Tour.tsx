"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
import { chat } from "@/components/assistant/chat";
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

/** The inbox list, its search box, and the first row the search leaves. */
const list = () => $(`main section${aria("Invoices")}`);
const searchBox = () => list() && ($("input", list()!) as HTMLInputElement | null);
const firstRow = () => list() && $$("tbody tr", list()!).find(visible);
const rowLink = () => {
  const r = firstRow();
  return r && ($("a[href^='/invoices/']", r) ?? r);
};
/** The Comptabilité Léman SA card on the Overview calendar, and Tuesday the 2nd before it. */
function lemanDrag(): { card: HTMLElement; to: HTMLElement; via?: HTMLElement } | null {
  const cal = $("main section[aria-labelledby=pp-c]");
  if (!cal) return null;
  const card = $$(".pp-inv", cal).find((c) => /Comptabilit/i.test(c.getAttribute("title") ?? "")) as HTMLElement | undefined;
  if (!card) return dragPick();
  const days = $$(".pp-day", cal) as HTMLElement[];
  const i = days.indexOf(card.closest(".pp-day") as HTMLElement);
  for (let j = i - 1; j >= 0 && j >= i - 10; j--) {
    if ((days[j].dataset.day ?? "").endsWith("-02")) return { card, to: days[j], via: days[j + 1] !== card.closest(".pp-day") ? days[j + 1] : undefined };
  }
  return dragPick();
}
const fieldsPanel = () => $("main [role=tabpanel]");
const nowGroup = () => $("main section[data-group=now]");
const nowRows = () => (nowGroup() ? $$(".pp-list > li", nowGroup()!) : []);
const customRule = () =>
  $$("main section[aria-labelledby=sec-title] li").find((li) => /second approval|Zweitfreigabe|seconde approbation/i.test(txt(li))) ??
  $$("main section[aria-labelledby=sec-title] li")[0];

/** One arrow press = one step. Each holds where it ends until the next press. */
const STEPS: Step[] = [
  {
    // 1. Inbox: slowly down the list and back up.
    async run(T) {
      closeOscar();
      await T.nav(routes.inbox);
      const s = searchBox();
      if (s?.value) setInput(s, "");
      await T.point(() => list() && $$("tbody tr", list()!)[3]);
      await T.wait(300);
      await T.scroll(Math.min(1800, document.documentElement.scrollHeight - innerHeight), 2600);
      await T.wait(600);
      await T.scroll(0, 2200);
    },
  },
  {
    // 2. Search for PL.
    async run(T) {
      await T.go(routes.inbox);
      await T.type(searchBox, "PL");
      (document.activeElement as HTMLElement | null)?.blur();
    },
  },
  {
    // 3. Rest on the first row: the IBAN that fails a check.
    async run(T) {
      await T.point(rowLink);
    },
  },
  {
    // 4. Open it; let the photo straighten and the fields land.
    async run(T) {
      await T.click(rowLink);
      await T.until(() => location.pathname.startsWith("/invoices/"), 5000);
      await T.wait(400);
      await T.until(() => !$("main div.cursor-pointer[title]"), 15000);
    },
  },
  {
    // 5. The extracted fields.
    async run(T) {
      await T.point(fieldsPanel);
    },
  },
  {
    // 6. Edit the IBAN: the pencil opens the correction form.
    async run(T) {
      const pencil = () => $(`main [role=tabpanel] [data-field='iban'] button${aria("Correct IBAN")}`) ?? $("main [role=tabpanel] [data-field='iban'] button:last-of-type");
      await T.point(() => $("main [role=tabpanel] [data-field='iban']"));
      const p = pencil() as HTMLElement | null;
      if (p) p.style.opacity = "1";
      await T.wait(300);
      await T.click(pencil);
      await T.wait(300);
      if (p) p.style.opacity = "";
    },
  },
  {
    // 7. Cancel the edit.
    async run(T) {
      await T.click(byText("main [role=tabpanel] form[data-field] button", ["Cancel"]));
      (document.activeElement as HTMLElement | null)?.blur();
    },
  },
  {
    // 8. Hover the IBAN on the standardized sheet: the cut-out of where it is printed on the original.
    async run(T) {
      const el = () => $("main [data-sheet='iban']") ?? $("main [data-sheet]");
      await T.point(el);
      // The cut-out closes on any scroll, so let scrolling settle, then hover until it shows.
      let last = Date.now();
      const onScroll = () => (last = Date.now());
      window.addEventListener("scroll", onScroll, true);
      try {
        await T.until(() => Date.now() - last > 400, 2500);
        const peek = () => $$("body > [role=tooltip]").some((d) => /original|check failed|Original|Prüfung|contrôle/i.test(txt(d)));
        for (let i = 0; i < 8 && !peek(); i++) {
          el()?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: null }));
          await T.wait(250);
        }
      } finally {
        window.removeEventListener("scroll", onScroll, true);
      }
    },
  },
  {
    // 9. The risk score: open it.
    async run(T) {
      $("main [data-sheet='iban']")?.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
      await T.point(risk);
      await T.wait(400);
      if (!$("button[aria-expanded=true]", risk() ?? document.body)) {
        await T.click(() => risk() && $("button[aria-expanded]", risk()!));
      }
    },
  },
  {
    // 10. How it's calculated.
    async run(T) {
      await T.click(byText(`main section${aria("Invoice risk score")} button`, ["▸ How it’s calculated", "How it’s calculated"]));
    },
  },
  {
    // 11. Close the formula, then the whole risk card.
    async run(T) {
      await T.click(byText(`main section${aria("Invoice risk score")} button`, ["▾ Hide formula", "Hide formula"]));
      await T.wait(500);
      await T.click(() => risk() && $("button[aria-expanded=true]", risk()!));
    },
  },
  {
    // 12. Ask Oscar.
    async run(T) {
      chat.reset();
      await T.click(() => $$("button[aria-keyshortcuts]:not([data-assistant])").find(visible));
      await T.until(() => !!oscar());
    },
  },
  {
    // 13. Why does the check fail?
    async run(T) {
      await T.type(() => oscar() && $("textarea", oscar()!), "Why does the check fail?");
      await T.click(() => oscar() && $(aria("Send"), oscar()!));
      await T.until(oscarBusy, 2000);
      await T.until(() => !oscarBusy(), 30000);
    },
  },
  {
    // 14. Close Oscar.
    async run(T) {
      await T.click(() => oscar() && $(aria("Close Oscar"), oscar()!));
    },
  },
  {
    // 15. Back to the Inbox.
    async run(T) {
      closeOscar();
      await T.nav(routes.inbox);
    },
  },
  {
    // 16. Overview.
    async run(T) {
      if (movedByDemo) setPayDate(movedByDemo, null);
      movedByDemo = null;
      await T.nav(routes.overview);
      await T.point(() => $("main section[aria-labelledby=pp-c]"));
    },
  },
  {
    // 17. Comptabilité Léman SA: Friday 5th → Tuesday 2nd.
    async run(T) {
      await T.go(routes.overview);
      const p = lemanDrag();
      if (p) await T.drag(p);
    },
  },
  {
    // 18. Pay plan.
    async run(T) {
      planActions.reset();
      await T.nav(routes.payPlan);
    },
  },
  {
    // 19. Pay this week.
    async run(T) {
      await T.point(() => $("main #pp-now"));
      await T.wait(500);
      await T.point(() => $("main [data-fig=now]"));
    },
  },
  {
    // 20. Down into its invoices.
    async run(T) {
      const rows = nowRows();
      for (const r of rows.slice(0, 3)) {
        await T.point(() => r);
        await T.wait(700);
      }
    },
  },
  {
    // 21. Settings.
    async run(T) {
      await T.nav(routes.settings);
    },
  },
  {
    // 22. Custom checks.
    async run(T) {
      await T.click(byText("main nav button, main aside button, main button", ["Custom checks"]));
    },
  },
  {
    // 23. Large payment: second approval.
    async run(T) {
      await T.point(customRule);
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

  const running = useRef(false);
  const pending = useRef(0);

  /** Plays one step, then holds. A press during a step is kept and played after it. */
  const runStep = useCallback(
    async (i: number) => {
      if (!active.current) return;
      if (i >= STEPS.length) {
        finished.current = true;
        return stop();
      }
      i = Math.max(0, i);
      idx.current = i;
      running.current = true;
      const tok = ++token.current;
      try {
        await STEPS[i].run(makeT(tok));
      } catch (e) {
        if (e !== CANCEL) console.error(e);
      } finally {
        if (tok === token.current) running.current = false;
      }
      if (tok === token.current && active.current && pending.current > 0) {
        pending.current--;
        void runStep(idx.current + 1);
      }
    },
    [makeT, stop],
  );

  /** D: arms the demo. Nothing shows until the first arrow press. */
  const arm = useCallback(() => {
    if (getDataset().source !== "train") datasetActions.setSource("train");
    if (movedByDemo) setPayDate(movedByDemo, null);
    movedByDemo = null;
    chat.reset();
    active.current = true;
    finished.current = false;
    idx.current = -1;
    pending.current = 0;
    running.current = false;
    if (rootRef.current) rootRef.current.hidden = false;
  }, []);

  // Started from Settings: arm and play that step.
  useEffect(() => {
    const on = (e: Event) => {
      arm();
      void runStep(Number((e as CustomEvent).detail) || 0);
    };
    window.addEventListener(START_EVENT, on);
    return () => window.removeEventListener(START_EVENT, on);
  }, [arm, runStep]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable;
      if (!active.current) {
        if (enabled && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "d" || e.key === "D")) {
          e.preventDefault();
          arm();
        }
        return;
      }
      const next = ["ArrowRight", "PageDown"].includes(e.key) || ([" ", "Enter"].includes(e.key) && !typing);
      const back = ["ArrowLeft", "PageUp"].includes(e.key);
      if (next) {
        e.preventDefault();
        e.stopPropagation();
        if (running.current) pending.current = Math.min(1, pending.current + 1);
        else void runStep(idx.current + 1);
      } else if (back) {
        e.preventDefault();
        e.stopPropagation();
        // Plays the last step again.
        if (!running.current && idx.current >= 0) void runStep(idx.current);
      } else if (e.key === "Escape") {
        e.preventDefault();
        pending.current = 0;
        running.current = false;
        stop();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [enabled, arm, runStep, stop]);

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
