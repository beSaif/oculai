/* The demo: beats played on the real screens, shown only with a moving cursor, click ripples.
   No highlight, no captions, no on-screen controls.
   D starts (it plays through on its own) · → / Space next · ← back · Esc ends · #demo=N opens beat N.
   Each beat sets up its own state, so jumping around is safe. The comment on each beat says
   what it shows; nothing is displayed. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const CANCEL = Symbol("cancel");
  /** Pause between two beats when the demo plays on by itself. */
  const NEXT_PAUSE = 900;
  const App = () => window.App;

  /* ---------- small finders ---------- */
  const DEMO = "doc-00aa7906af32";
  const byText = (sel, re) => () => $$(sel).find((b) => re.test(txt(b)));
  const decision = () => $("main section[aria-labelledby=ddec-h]");
  const uidField = () => $("main [role=tabpanel] button[aria-label^='UID']");
  const risk = () => $("main section[aria-label='Invoice risk score']");
  /** The "MODEL" half of the expanded risk card: how sure the model is about what it read. */
  const modelPart = () => {
    const r = risk();
    const h = r && $$("*", r).find((e) => e.children.length === 0 && /^MODEL\b/i.test(txt(e)));
    return h && (h.closest("div:has(> * + *)") || h.parentElement);
  };
  /** A Pay plan group ("now", "wait") and its headline figure. */
  const ppGroup = (g) => () => $(`main [data-group=${g}]`);
  const ppFig = (g) => () => $(`main [data-fig=${g}]`);
  /** A row of the Pay plan (in page order, across the groups), and its buttons. */
  const ppRow = (i) => $$("main .pp-list > li")[i];
  const ppBtn = (i, re) => () => ppRow(i) && $$("button", ppRow(i)).find((b) => re.test(txt(b)));
  /** A Pay invoice on the Overview calendar that can be dragged, and a business day two cells before it. */
  const dragPick = () => {
    const days = $$("main section[aria-labelledby=pp-c] .pp-day");
    for (const card of $$("main section[aria-labelledby=pp-c] .pp-inv.is-movable")) {
      const i = days.indexOf(card.closest(".pp-day"));
      const to = [days[i - 2], days[i - 1], days[i + 1]].find((d) => d && !d.classList.contains("is-off") && !d.classList.contains("is-out") && !$(".pp-inv", d));
      if (to) return { card, from: days[i], to, via: days[i - 1] };
    }
    return null;
  };

  /* ---------- the beats ---------- */
  const STEPS = [
    {
      // Inbox: the cursor takes the sidebar to it, then a quick scroll down the list and back.
      async run(T) {
        App().reset();
        await T.nav("/inbox");
        const list = () => $("main section[aria-label=Invoices]");
        await T.spot(list, { scroll: false });
        await T.point(() => list() && $$("tbody tr", list())[6]);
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
        App().reset();
        await T.nav("/inbox");
        const search = () => $("main section[aria-label=Invoices] input[type=search]");
        await T.spot(search);
        await T.type(search, "Auttomatisme");
        await T.wait(400);
        const link = () => $(`main a[href='/invoices/${DEMO}']`);
        await T.spot(() => link() && link().closest("tr"));
        await T.wait(600);
        await T.click(link);
        T.hide();
        await T.spot(() => $("main section[aria-label=Document]"), { scroll: false });
        await App().introDone;
        await T.wait(1600);
      },
    },
    {
      // Confidence: the risk score opens on how sure the model is (OCR extraction, LLM reasoning)
      // and what paying it would risk.
      async run(T) {
        App().reset();
        App().inv(DEMO, { view: "standard", panel: "fields" });
        App().go("/invoices/" + DEMO);
        await T.spot(risk);
        await T.wait(700);
        await T.click(() => risk() && $("button", risk()));
        await T.spot(risk, { scroll: false });
        await T.wait(1400);
        await T.spot(modelPart, { scroll: false });
        await T.point(modelPart);
        await T.wait(2200);
      },
    },
    {
      // Fields: each one shows where it is printed. This UID is the one a check failed on.
      async run(T) {
        App().reset();
        App().inv(DEMO, { view: "standard", panel: "fields" });
        App().go("/invoices/" + DEMO);
        await T.spot(() => $("main [role=tabpanel]"));
        await T.wait(1000);
        await T.click(uidField);
        await T.spot(() => [$("main [data-sheet='uid']"), uidField()]);
        await T.wait(2000);
      },
    },
    {
      // Ask Oscar: the assistant reads the invoice and says whether to pay it, then shows where
      // the IBAN is printed, on the page and in the field list.
      async run(T) {
        App().reset();
        App().inv(DEMO, { view: "standard", panel: "fields" });
        App().go("/invoices/" + DEMO);
        const panel = () => $("#shell > aside[aria-label=Oscar]");
        await T.click(() => $("#shell > aside[aria-label=Sidebar] button[aria-keyshortcuts]"));
        await T.spot(panel, { scroll: false });
        await T.wait(800);
        await T.click(() => panel() && $$("button", panel()).find((b) => /^Should I pay this/.test(txt(b))));
        await App().oscarDone;
        await T.wait(2400);
        await T.type(() => panel() && $("textarea", panel()), "Where is the IBAN on the page?");
        await T.click(() => panel() && $("button[aria-label=Send]", panel()));
        await App().oscarDone;
        await T.spot(() => [panel(), $("main [data-sheet='iban']"), $("main [role=tabpanel] button[aria-label^='IBAN']")], { scroll: false });
        await T.point(() => $("main [data-sheet='iban']"));
        await T.wait(2800);
      },
    },
    {
      // Checks against the company database. One fails, so the answer is Don't pay: Block & flag.
      async run(T) {
        App().reset();
        App().inv(DEMO, { view: "standard", panel: "fields" });
        App().go("/invoices/" + DEMO);
        await T.click(byText("main [role=tab]", /^Checks/));
        await T.spot(() => $("main [role=tabpanel]"));
        await T.wait(1800);
        await T.spot(decision);
        await T.point(decision);
        await T.wait(1000);
        await T.click(byText("main section[aria-labelledby=ddec-h] button", /^Block/));
        await T.spot(decision, { scroll: false });
        await T.wait(1200);
      },
    },
    {
      // Overview: every invoice on its due date. Press and hold a Pay invoice and drag it to the day to pay it.
      async run(T) {
        App().reset();
        await T.nav("/overview");
        await T.spot(() => $("main section[aria-labelledby=pp-c]") || $("main"));
        await T.wait(900);
        const p = dragPick();
        if (p) await T.drag(p);
        await T.wait(1400);
      },
    },
    {
      // Vendors: the vendor master every invoice is checked against.
      async run(T) {
        App().reset();
        await T.nav("/vendors");
        await T.spot(() => $("main section[aria-labelledby=vl-title]"));
        await T.wait(800);
        await T.click(() => $$("main section[aria-labelledby=vl-title] button[aria-label*=', V-']")[5]);
        await T.spot(() => $("main section[aria-label='Vendor record']"), { scroll: false });
        await T.wait(1400);
        await T.click(() => $$("main [aria-label='Vendor record sections'] button")[1]);
        await T.wait(1200);
      },
    },
    {
      // Pay plan: pay only what's due. What has to go out this week, and the cash that can wait
      // and stays in the account. Then Schedule on one of this week's.
      async run(T) {
        App().reset();
        await T.nav("/pay-plan");
        for (const [g, ms] of [["now", 2000], ["wait", 2400]]) {
          await T.spot(ppGroup(g));
          await T.point(ppFig(g));
          await T.wait(ms);
        }
        await T.spot(ppGroup("now"));
        await T.click(ppBtn(0, /^Schedule$/));
        await T.wait(1200);
        T.hide();
        await T.wait(1400);
      },
    },
  ];

  /* ---------- DOM ---------- */
  const NS = "http://www.w3.org/2000/svg";
  const root = document.createElement("div");
  root.id = "tour";
  root.hidden = true;
  root.innerHTML = `
    <svg class="t-dim" width="100%" height="100%" style="position:fixed;inset:0;width:100vw;height:100vh">
      <defs><mask id="t-mask"><rect x="0" y="0" width="100%" height="100%" fill="#fff"/><g class="t-holes"></g></mask></defs>
      <rect class="t-shade" x="0" y="0" width="100%" height="100%" fill="rgba(23,23,23,0.52)" mask="url(#t-mask)"/>
    </svg>
    <div class="t-rings"></div>
    <div class="t-cursor"><svg width="26" height="26" viewBox="0 0 26 26"><path d="M4 2.5v18.2l5-4.6 3.4 7.6 3.3-1.5-3.3-7.4 6.9-.4z" fill="#171717" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg></div>
`;
  root.setAttribute("aria-hidden", "true");
  document.body.append(root);

  const holesG = $(".t-holes", root);
  const rings = $(".t-rings", root);
  const cursor = $(".t-cursor", root);

  /* ---------- state ---------- */
  let active = false;
  let idx = -1;
  let token = 0;
  let spotGetter = null;
  let tone = "";
  let cur = []; // animated hole rects
  let doneIdx = -1;
  let finished = false; // ran past the last beat (D then starts over)
  /** Where D picks up: the beat Esc stopped on, or the start once the demo has run to the end. */
  const resumeAt = () => (finished || idx < 0 ? 0 : idx);

  const resolve = (g) => {
    let v = typeof g === "function" ? g() : g;
    if (!Array.isArray(v)) v = [v];
    return v
      .map((el) => (Array.isArray(el) ? el.filter((x) => x && x.isConnected) : el))
      .filter((el) => el && (Array.isArray(el) ? el.length : el.isConnected));
  };

  /** The element's box, clipped by every scrolling ancestor and the viewport. */
  function boxOf(el) {
    if (Array.isArray(el)) {
      const bs = el.map(boxOf).filter(Boolean);
      if (!bs.length) return null;
      const x = Math.min(...bs.map((b) => b.x));
      const y = Math.min(...bs.map((b) => b.y));
      return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
    }
    const r = el.getBoundingClientRect();
    let b = { l: r.left, t: r.top, r: r.right, b: r.bottom };
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/(auto|scroll|hidden)/.test(cs.overflowY + cs.overflowX)) {
        const pr = p.getBoundingClientRect();
        b = { l: Math.max(b.l, pr.left), t: Math.max(b.t, pr.top), r: Math.min(b.r, pr.right), b: Math.min(b.b, pr.bottom) };
      }
    }
    const vw = innerWidth;
    const vh = innerHeight;
    b = { l: Math.max(b.l, -20), t: Math.max(b.t, -20), r: Math.min(b.r, vw + 20), b: Math.min(b.b, vh + 20) };
    if (b.r - b.l < 2 || b.b - b.t < 2) return null;
    const pad = 6;
    return { x: b.l - pad, y: b.t - pad, w: b.r - b.l + pad * 2, h: b.b - b.t + pad * 2 };
  }

  let lastT = 0;
  function frame(now) {
    if (!active) return;
    const dt = Math.min(200, Math.max(0, now - (lastT || now - 16)));
    if (now !== Infinity) lastT = now;
    const k = now === Infinity ? 1 : 1 - Math.exp(-dt / 70);
    const tgt = resolve(spotGetter).map(boxOf).filter(Boolean);
    while (cur.length < tgt.length) {
      const from = cur[cur.length - 1] || { x: innerWidth / 2, y: innerHeight / 2, w: 0, h: 0 };
      cur.push({ ...from });
    }
    cur.length = tgt.length;
    cur.forEach((c, i) => {
      const t = tgt[i];
      for (const p of ["x", "y", "w", "h"]) c[p] += (t[p] - c[p]) * k;
    });
    while (holesG.children.length < cur.length) {
      const r = document.createElementNS(NS, "rect");
      r.setAttribute("rx", "10");
      r.setAttribute("fill", "#000");
      holesG.appendChild(r);
      rings.appendChild(Object.assign(document.createElement("div"), { className: "t-ringbox" }));
    }
    root.classList.toggle("t-green", tone === "green");
    [...holesG.children].forEach((r, i) => {
      const c = cur[i];
      r.style.display = c ? "" : "none";
      rings.children[i].style.display = c ? "" : "none";
      if (!c) return;
      r.setAttribute("x", c.x);
      r.setAttribute("y", c.y);
      r.setAttribute("width", Math.max(0, c.w));
      r.setAttribute("height", Math.max(0, c.h));
      Object.assign(rings.children[i].style, { left: c.x + "px", top: c.y + "px", width: Math.max(0, c.w) + "px", height: Math.max(0, c.h) + "px" });
    });
    if (now !== Infinity) requestAnimationFrame(frame);
  }

  /* ---------- the beat API ---------- */
  async function ensureVisible(el) {
    const r = el.getBoundingClientRect();
    if (r.top >= 70 && r.bottom <= innerHeight - 90) return;
    const tall = r.height > innerHeight - 200;
    el.scrollIntoView({ behavior: "smooth", block: tall ? "start" : "center" });
    await sleep(520);
    // Chrome sometimes drops a smooth scroll to an inline element inside a nested scroller.
    const r2 = el.getBoundingClientRect();
    if (r2.top < 70 || r2.bottom > innerHeight - 90) {
      el.scrollIntoView({ block: tall ? "start" : "center" });
      await sleep(60);
    }
  }

  function makeT(tok) {
    const live = () => {
      if (tok !== token || !active) throw CANCEL;
    };
    /** Glides the cursor onto an element; returns the point it rests on. */
    async function moveTo(el) {
      await ensureVisible(el);
      live();
      const r = el.getBoundingClientRect();
      const x = r.left + Math.min(r.width / 2, 60);
      const y = r.top + r.height / 2;
      cursor.classList.add("t-show");
      cursor.style.transform = `translate(${x - 4}px, ${y - 3}px)`;
      await sleep(480);
      live();
      return { x, y };
    }
    const T = {
      async wait(ms) {
        await sleep(ms);
        live();
      },
      async spot(getter, { scroll = true, tone: tn = "" } = {}) {
        live();
        spotGetter = getter;
        tone = tn;
        const first = [].concat(resolve(getter)[0] || [])[0];
        if (scroll && first) {
          await ensureVisible(first);
          live();
        }
      },
      /** Hides the cursor (it comes back with the next point or click). */
      hide() {
        live();
        cursor.classList.remove("t-show");
      },
      /** Scrolls the page to a position, eased, over a set time. */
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
      /** Press and hold a calendar card, carry it over the days (they light up where it can go), drop it. */
      async drag({ card, from, to, via }) {
        live();
        const cal = card.closest("section");
        const days = $$(".pp-day", cal);
        const at = (el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left + Math.min(r.width / 2, 60), y: r.top + Math.min(r.height / 2, 22) };
        };
        const p0 = await moveTo(card);
        const ring = document.createElement("div");
        ring.className = "t-ring t-hold";
        ring.style.left = p0.x + "px";
        ring.style.top = p0.y + "px";
        root.appendChild(ring);
        setTimeout(() => ring.remove(), 700);
        await sleep(380);
        live();
        // Lift: a copy follows the cursor, the days that can take it turn green.
        const r0 = card.getBoundingClientRect();
        const ghost = card.cloneNode(true);
        ghost.className += " t-ghost";
        Object.assign(ghost.style, { left: r0.left + "px", top: r0.top + "px", width: r0.width + "px" });
        root.appendChild(ghost);
        card.style.opacity = "0.35";
        cal.classList.add("is-dragging");
        days.forEach((d) => d.classList.add(d.classList.contains("is-off") ? "no-drop" : "can-drop"));
        const dx = r0.left - p0.x;
        const dy = r0.top - p0.y;
        const carry = async (cell) => {
          days.forEach((d) => d.classList.toggle("is-over", d === cell));
          const p = at(cell);
          cursor.style.transform = `translate(${p.x - 4}px, ${p.y - 3}px)`;
          ghost.style.transform = `translate(${p.x + dx - r0.left}px, ${p.y + dy - r0.top}px) rotate(-2deg)`;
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
          // Drop: the card lands on its new pay day and keeps its due date.
          ghost.remove();
          card.style.opacity = "";
          cal.classList.remove("is-dragging");
          days.forEach((d) => d.classList.remove("can-drop", "no-drop", "is-over"));
        }
        const n = txt($(".pp-day-n", from)).split(" ")[0];
        const mo = (txt($(".pp-head", cal)).match(/[A-Z][a-z]{2}/) || [""])[0];
        $(".pp-day-h", to).after(card);
        card.classList.add("is-moved");
        const lines = $$(".pp-chip-a", card);
        if (lines[1]) lines[1].textContent = `Pay · due ${n} ${mo}`;
      },
      /** Goes to a page the way a person would: the cursor clicks its link in the sidebar. */
      async nav(href) {
        live();
        if (App().S.route === href) return App().go(href);
        // The desktop sidebar, or the narrow-screen header when the sidebar is hidden.
        await T.click(() => $$(`#shell nav[aria-label=Main] a[href='${href}']`).find((a) => a.getClientRects().length));
        if (App().S.route !== href) App().go(href);
        await sleep(250);
        live();
      },
      /** Moves the cursor onto an element without clicking it. */
      async point(getter) {
        live();
        const el = resolve(getter)[0];
        if (el) await moveTo(el);
      },
      async click(getter) {
        live();
        let el = resolve(getter)[0];
        if (!el) return;
        const { x, y } = await moveTo(el);
        el = resolve(getter)[0] || el;
        const ring = document.createElement("div");
        ring.className = "t-ring";
        ring.style.left = x + "px";
        ring.style.top = y + "px";
        root.appendChild(ring);
        setTimeout(() => ring.remove(), 600);
        await sleep(140);
        live();
        (resolve(getter)[0] || el).click();
        await sleep(220);
        live();
      },
      /** Clicks into a field and types, one key at a time. */
      async type(getter, text) {
        live();
        if (!resolve(getter)[0]) return;
        await T.click(getter);
        const el = resolve(getter)[0];
        if (!el) return;
        el.focus();
        for (let i = 1; i <= text.length; i++) {
          await sleep(65);
          live();
          el.value = text.slice(0, i);
          el.dispatchEvent(new Event("input", { bubbles: true }));
        }
        el.blur();
      },
      async until(cond, max = 8000) {
        const t0 = Date.now();
        while (!cond() && Date.now() - t0 < max) {
          await sleep(120);
          live();
        }
      },
    };
    return T;
  }

  async function goStep(i) {
    if (!active) return;
    if (i < 0) i = 0;
    if (i >= STEPS.length) {
      finished = true;
      return stop();
    }
    finished = false;
    idx = i;
    const tok = ++token;
    history.replaceState(null, "", "#demo=" + (i + 1));
    try {
      await STEPS[i].run(makeT(tok));
      doneIdx = i;
    } catch (e) {
      if (e === CANCEL) return;
      console.error(e);
    }
    // Plays on by itself: a short pause, then the next beat (→ / ← still skip; the last one ends the demo).
    await sleep(NEXT_PAUSE);
    if (active && tok === token) goStep(i + 1);
  }

  function start(i = 0) {
    if (!App() || !App().ready) {
      document.addEventListener("app:ready", () => start(i), { once: true });
      return;
    }
    if (!active) {
      active = true;
      root.hidden = false;
      document.documentElement.classList.add("t-on");
      cur = [];
      lastT = 0;
      requestAnimationFrame(frame);
    }
    goStep(i);
  }

  function stop() {
    active = false;
    token++;
    root.hidden = true;
    cursor.classList.remove("t-show");
    document.documentElement.classList.remove("t-on");
    spotGetter = null;
    history.replaceState(null, "", "#" + App().S.route);
  }

  /* ---------- keys (the only controls) ---------- */
  /* Embedded in the pitch deck (an iframe), the deck cannot hear keys pressed in here.
     When the demo is not running, slide keys go up to the deck: → Space PageDown
     next slide, ← PageUp previous slide, Esc hands the keyboard back without moving. */
  const embedded = window.parent !== window;
  const toDeck = (dir) => window.parent.postMessage({ type: "deck-nav", dir }, "*");
  document.addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    if (!active) {
      const mods = e.ctrlKey || e.metaKey || e.altKey;
      // A number field (the Pay plan budgets) cannot take a "d", so D still starts the demo there.
      const textField = typing && !(e.target.tagName === "INPUT" && e.target.type === "number");
      if (!textField && !mods && (e.key === "d" || e.key === "D")) {
        e.preventDefault();
        if (typing) e.target.blur();
        start(resumeAt());
      } else if (embedded && !typing && !mods && !e.defaultPrevented) {
        const onButton = /^(BUTTON|A|SUMMARY)$/.test(e.target.tagName);
        if (["ArrowRight", "PageDown"].includes(e.key) || (e.key === " " && !onButton)) {
          e.preventDefault();
          toDeck(1);
        } else if (["ArrowLeft", "PageUp"].includes(e.key)) {
          e.preventDefault();
          toDeck(-1);
        } else if (e.key === "Escape") {
          toDeck(0);
        }
      }
      return;
    }
    if (["ArrowRight", "PageDown", " ", "Enter"].includes(e.key) && !(typing && e.key === " ")) {
      e.preventDefault();
      goStep(idx + 1);
    } else if (["ArrowLeft", "PageUp"].includes(e.key)) {
      e.preventDefault();
      goStep(idx - 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      stop();
    }
  });

  const fromHash = () => {
    const m = location.hash.match(/^#demo=(\d+)/);
    if (m && !(active && +m[1] - 1 === idx)) start(Math.max(0, Math.min(STEPS.length - 1, +m[1] - 1)));
  };
  window.addEventListener("hashchange", fromHash);
  fromHash();
  /* The pitch deck starts the demo with {type:"demo-start"} when D is pressed there. */
  window.addEventListener("message", (e) => {
    if (!embedded || e.source !== window.parent || !e.data || e.data.type !== "demo-start") return;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    window.focus();
    start(resumeAt());
  });

  window.Tour = {
    start,
    stop,
    /** Settles the spotlight at once (for checks while the page is in the background). */
    settle: () => {
      if (active) frame(Infinity);
    },
    get done() {
      return doneIdx;
    },
    get active() {
      return active;
    },
  };
})();
