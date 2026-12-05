/* Guided demo: 4 chapters, 7 beats, played on the real screens.
   → / Space next · ← back · Esc ends · D (or the button) starts · #demo=N opens beat N.
   Each beat sets up its own state, so jumping around is safe. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const CANCEL = Symbol("cancel");
  const App = () => window.App;

  const CH = ["Inbox", "Invoice", "Vendors", "Pay plan"];

  /* ---------- small finders ---------- */
  const viewTab = (i) => () => $$("main [aria-label='Saved views'] button")[i];
  const invTab = (i) => () => $$("main [aria-label='Invoice details'] button")[i];
  const fieldBtn = (i) => () => $$("main [role=tabpanel][aria-label=Fields] button[aria-pressed]")[i];
  const vendorBtn = (name) => () => $$("main section[aria-labelledby=vl-title] ul > li > button").find((b) => txt(b).startsWith(name));
  const decision = () => $("main section[aria-labelledby=dec-h]");

  /* ---------- the beats ---------- */
  const STEPS = [
    {
      ch: 0,
      title: "Every invoice",
      async run(T) {
        App().reset();
        App().go("/inbox");
        await T.spot(() => $("main section[aria-label=Invoices]"));
        T.say("One <mark>inbox</mark> for every invoice, with <mark>filters</mark> for Pay, Needs review and Don’t pay.");
        await T.wait(1400);
        await T.click(viewTab(3));
        await T.wait(1200);
        await T.click(viewTab(0));
      },
    },
    {
      ch: 0,
      title: "Upload",
      async run(T) {
        App().reset();
        App().go("/inbox");
        await T.spot(() => $("main [data-upload]"));
        T.say("<mark>Upload</mark> sits right in the inbox: read, extracted, checked and decided in seconds.");
        await T.wait(900);
        await T.click(() => $("main [data-upload]"));
        await T.spot(() => $("#up-modal .up-card"), { scroll: false });
        await T.click(() => $$("#up-modal button").find((b) => /sample/.test(txt(b))));
        await T.until(() => App().S.upload.step >= 7, 9000);
      },
    },
    {
      ch: 1,
      title: "The original",
      async run(T) {
        App().reset();
        App().go("/inbox");
        const link = () => $("main tbody a[href='/invoices/inv-002']");
        await T.spot(() => link() && link().closest("tr"));
        T.say("Open one the checks stopped: <mark>Bureau Lemaire SA</mark>.");
        await T.wait(900);
        await T.click(link);
        await T.spot(() => $("main section[aria-label='Original document']"));
        T.say("The original, every value the OCR read <mark>highlighted</mark>.");
      },
    },
    {
      ch: 1,
      title: "Fields & JSON",
      async run(T) {
        App().reset();
        App().go("/invoices/inv-002");
        await T.click(invTab(1));
        await T.click(fieldBtn(6));
        await T.spot(() => [$("main article .outline-ink"), fieldBtn(6)()]);
        T.say("Every extracted field, with its confidence, links to its <mark>source</mark> on the paper.");
        await T.wait(2200);
        await T.click(() => $$("main [aria-label='Show extracted data as'] button")[1]);
        await T.spot(() => $("main section[aria-labelledby=fld-h]"), { scroll: false });
        T.say("The same result as <mark>JSON</mark>, ready for the payment system.");
      },
    },
    {
      ch: 1,
      title: "Checks & reject",
      async run(T) {
        App().reset();
        App().inv("inv-002", { rtab: "fields", ftab: "json" });
        App().go("/invoices/inv-002");
        await T.click(invTab(0));
        await T.spot(() => $("main section[aria-labelledby=chk-h]"));
        T.say("Nine checks. One failed: the <span class='t-red'>IBAN</span> isn’t the one on file.");
        await T.wait(1500);
        const ibanCheck = () => $$("main section[aria-labelledby=chk-h] details").find((d) => /^IBAN matches/.test(txt($("summary", d))));
        await T.click(() => ibanCheck() && $("summary", ibanCheck()));
        const compared = () => ibanCheck() && $(".grid", ibanCheck());
        await T.spot(compared);
        T.say("The two IBANs side by side: <span class='t-red'>CH56</span> at a bank this supplier never used, against <mark>CH21</mark> on file. 17 characters differ.");
        await T.wait(2800);
        const onPaper = () => $$("main article .iban-alert");
        await T.spot(() => [onPaper(), compared()]);
        T.say("And on the document itself, the wrong IBAN is marked in <span class='t-red'>red</span>.");
        await T.wait(2400);
        await T.spot(decision, { scroll: false });
        T.say("So the advice is <mark>Don’t pay</mark>, and one red button rejects it.");
        await T.wait(1400);
        await T.click(() => $$("main section[aria-labelledby=dec-h] button").find((b) => txt(b) === "Reject"));
        await T.spot(() => [$("main [aria-label^='Stamp']"), decision()]);
        T.say("<span class='t-red'>Rejected</span>: stamped, AP lead notified, logged.");
      },
    },
    {
      ch: 2,
      title: "Vendors",
      async run(T) {
        App().reset();
        App().go("/vendors");
        await T.spot(() => $("main section[aria-labelledby=vl-title]"));
        T.say("The <mark>vendor master</mark>, filtered by what needs attention.");
        await T.wait(1000);
        await T.click(() => $$("main [aria-label='Filter vendors'] button")[1]);
        await T.click(vendorBtn("Tipografia Ticino Sagl"));
        await T.click(() => $$("main [role=tab]").find((b) => txt(b).startsWith("Invoices")));
        await T.spot(() => [vendorBtn("Tipografia Ticino Sagl")(), $("main section[aria-label='Vendor record'] > div"), $$("main [aria-label='Filter vendors'] button")[1]], { scroll: false });
        T.say("<mark>FT 2026/118</mark> came in twice; the copy is caught as a <mark>duplicate</mark>.");
      },
    },
    {
      ch: 3,
      title: "Pay plan",
      async run(T) {
        App().reset();
        App().go("/pay-plan");
        await T.spot(() => $("main section[aria-labelledby=pp-bud]"));
        T.say("Set a <mark>budget</mark> for each week. The plan never spends more than that.");
        await T.wait(1800);
        await T.spot(() => $("main section[aria-labelledby=pp-q]"));
        T.say("Only invoices the checks cleared, ranked by <mark>due date and amount</mark>. Each one gets a pay day that fits the budget.");
        await T.wait(2400);
        await T.click(() => $("main [data-why='inv-011']"));
        await T.spot(() => $("main li[data-id='inv-011']"));
        T.say("<mark>Show reasoning</mark>: CHF 3’120.80 doesn’t fit the next two weeks, so it waits for Mon 21 Dec, the last day still on time.");
        await T.wait(3400);
        await T.click(() => $("main [data-sched='inv-011']"));
        await T.spot(() => $("main li[data-id='inv-011'] .pp-grid"), { scroll: false });
        T.say("<mark>Scheduled</mark> for Mon 21 Dec, in two weeks.");
        await T.wait(1400);
        await T.spot(() => $("main section[aria-labelledby=pp-c]"));
        T.say("Every payment on one <mark>calendar</mark>, next to its due date and the week’s budget.");
        await T.wait(2200);
        await T.click(() => $("main [data-chip='inv-011']"));
        await T.spot(() => [$("main [data-chip='inv-011']"), $("main .pp-pop")]);
        T.say("Click one to <mark>move</mark> it to another day or <span class='t-red'>cancel</span> it. Or just drag it.");
        await T.wait(2600);
        await T.click(() => $("main .pp-pop [data-popclose]"));
        await T.spot(() => $("main .pp-rem-cancel"));
        T.say("A <mark>reminder</mark> goes out two business days before, in time to cancel. Unscheduled ones get a nudge too.");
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
      <rect x="0" y="0" width="100%" height="100%" fill="rgba(23,23,23,0.52)" mask="url(#t-mask)"/>
    </svg>
    <div class="t-rings"></div>
    <div class="t-cap" role="status" aria-live="polite"><div class="t-eyebrow"></div><p class="t-text"></p></div>
    <div class="t-cursor"><svg width="26" height="26" viewBox="0 0 26 26"><path d="M4 2.5v18.2l5-4.6 3.4 7.6 3.3-1.5-3.3-7.4 6.9-.4z" fill="#171717" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg></div>
    <nav class="t-ctrl" aria-label="Guided demo">
      <div class="t-chs">${CH.map((c, i) => `<button type="button" data-ch="${i}"><i>${i + 1}</i><span>${c}</span></button>`).join("")}</div>
      <span class="t-sep"></span>
      <button type="button" class="t-ib t-prev" aria-label="Previous step"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg></button>
      <span class="t-n"></span>
      <button type="button" class="t-ib t-next" aria-label="Next step"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg></button>
      <button type="button" class="t-ib t-end" aria-label="End the demo"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <div class="t-bar"><i></i></div>
    </nav>`;
  const launch = document.createElement("button");
  launch.type = "button";
  launch.className = "t-launch";
  launch.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10.5-6.5z"/></svg>Guided demo <kbd>D</kbd>`;
  document.body.append(root, launch);

  const holesG = $(".t-holes", root);
  const rings = $(".t-rings", root);
  const cap = $(".t-cap", root);
  const capText = $(".t-text", root);
  const capEyebrow = $(".t-eyebrow", root);
  const cursor = $(".t-cursor", root);

  /* ---------- state ---------- */
  let active = false;
  let idx = -1;
  let token = 0;
  let spotGetter = null;
  let cur = []; // animated hole rects
  let capPos = null;
  let doneIdx = -1;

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
    // mask holes
    while (holesG.children.length < cur.length) {
      const r = document.createElementNS(NS, "rect");
      r.setAttribute("rx", "10");
      r.setAttribute("fill", "#000");
      holesG.appendChild(r);
      rings.appendChild(Object.assign(document.createElement("div"), { className: "t-ringbox" }));
    }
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
    placeCaption(tgt);
    if (now !== Infinity) requestAnimationFrame(frame);
  }

  function placeCaption(holes) {
    const vw = innerWidth;
    const vh = innerHeight;
    const bottomSafe = vh - 76;
    const W0 = Math.min(440, vw - 32);
    const gap = 16;
    const H = cap.offsetHeight;
    const hit = (x, y, w) => holes.some((h) => x < h.x + h.w + 6 && x + w > h.x - 6 && y < h.y + h.h + 6 && y + H > h.y - 6);
    const ok = (x, y, w) => x >= 12 && y >= 12 && x + w <= vw - 12 && y + H <= bottomSafe && !hit(x, y, w);
    const u = holes.length
      ? holes.reduce((a, h) => ({ x: Math.min(a.x, h.x), y: Math.min(a.y, h.y), r: Math.max(a.r, h.x + h.w), b: Math.max(a.b, h.y + h.h) }), { x: 1e9, y: 1e9, r: -1e9, b: -1e9 })
      : null;
    const clampX = (x, w) => Math.min(Math.max(12, x), vw - w - 12);
    const clampY = (y) => Math.min(Math.max(12, y), bottomSafe - H);
    const c = [];
    if (u) {
      c.push([clampX(u.x, W0), u.b + gap, W0]);
      c.push([clampX(u.x, W0), u.y - gap - H, W0]);
      const sideR = vw - 12 - (u.r + gap);
      const wR = Math.min(W0, sideR);
      if (wR >= 280) c.push([u.r + gap, clampY(u.y), wR]);
      const sideL = u.x - gap - 12;
      const wL = Math.min(W0, sideL);
      if (wL >= 280) c.push([u.x - gap - wL, clampY(u.y), wL]);
      // per hole, around the first one
      const h = holes[0];
      c.push([clampX(h.x, W0), h.y + h.h + gap, W0]);
      c.push([clampX(h.x, W0), h.y - gap - H, W0]);
    }
    c.push([vw - W0 - 24, bottomSafe - H - 8, W0], [24 + (vw > 900 ? 232 : 0), bottomSafe - H - 8, W0], [vw - W0 - 24, 24, W0]);
    const pick = c.find(([x, y, w]) => ok(x, y, w)) || [Math.round((vw - W0) / 2), bottomSafe - H - 8, W0];
    const [x, y, w] = pick;
    if (!capPos || Math.abs(capPos[0] - x) > 1 || Math.abs(capPos[1] - y) > 1 || capPos[2] !== w) {
      capPos = [x, y, w];
      cap.style.width = w + "px";
      cap.style.left = x + "px";
      cap.style.top = y + "px";
    }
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
    return {
      async wait(ms) {
        await sleep(ms);
        live();
      },
      async spot(getter, { scroll = true } = {}) {
        live();
        spotGetter = getter;
        const first = [].concat(resolve(getter)[0] || [])[0];
        if (scroll && first) {
          await ensureVisible(first);
          live();
        }
      },
      say(html) {
        live();
        capText.innerHTML = html;
        capText.classList.remove("t-swap");
        void capText.offsetWidth;
        capText.classList.add("t-swap");
      },
      async click(getter) {
        live();
        let el = resolve(getter)[0];
        if (!el) return;
        await ensureVisible(el);
        live();
        el = resolve(getter)[0] || el;
        const r = el.getBoundingClientRect();
        const x = r.left + Math.min(r.width / 2, 60);
        const y = r.top + r.height / 2;
        cursor.classList.add("t-show");
        cursor.style.transform = `translate(${x - 4}px, ${y - 3}px)`;
        await sleep(480);
        live();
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
      async until(cond, max = 8000) {
        const t0 = Date.now();
        while (!cond() && Date.now() - t0 < max) {
          await sleep(120);
          live();
        }
      },
    };
  }

  function updateCtrl() {
    const s = STEPS[idx];
    $$(".t-chs button", root).forEach((b) => (+b.dataset.ch === s.ch ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current")));
    $(".t-n", root).textContent = `${idx + 1}/${STEPS.length}`;
    $(".t-bar i", root).style.width = ((idx + 1) / STEPS.length) * 100 + "%";
    $(".t-prev", root).disabled = idx === 0;
    capEyebrow.innerHTML = `<b>${s.ch + 1}</b><span>${CH[s.ch]}</span>${CH[s.ch] !== s.title ? " · " + s.title : ""}`;
  }

  async function goStep(i) {
    if (!active) return;
    if (i < 0) i = 0;
    if (i >= STEPS.length) return stop();
    idx = i;
    const tok = ++token;
    updateCtrl();
    capText.innerHTML = "";
    history.replaceState(null, "", "#demo=" + (i + 1));
    try {
      await STEPS[i].run(makeT(tok));
      doneIdx = i;
    } catch (e) {
      if (e !== CANCEL) console.error(e);
    }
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
      capPos = null;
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

  /* ---------- controls ---------- */
  $(".t-next", root).addEventListener("click", () => goStep(idx + 1));
  $(".t-prev", root).addEventListener("click", () => goStep(idx - 1));
  $(".t-end", root).addEventListener("click", stop);
  $$(".t-chs button", root).forEach((b) => b.addEventListener("click", () => goStep(STEPS.findIndex((s) => s.ch === +b.dataset.ch))));
  launch.addEventListener("click", () => start(0));
  /* Embedded in the pitch deck (an iframe), the deck cannot hear keys pressed in here.
     When the guided demo is not running, slide keys go up to the deck: → Space PageDown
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
        start(0);
      }
      else if (embedded && !typing && !mods && !e.defaultPrevented) {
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
  /* The pitch deck starts the guided demo with {type:"demo-start"} when D is pressed there. */
  window.addEventListener("message", (e) => {
    if (!embedded || e.source !== window.parent || !e.data || e.data.type !== "demo-start") return;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    window.focus();
    start(0);
  });

  window.Tour = {
    start,
    stop,
    /** Settles the spotlight at once (for checks while the page is in the background). */
    settle: () => {
      if (!active) return;
      cap.style.transition = "none";
      frame(Infinity);
      void cap.offsetWidth;
      cap.style.transition = "";
    },
    get done() {
      return doneIdx;
    },
    get active() {
      return active;
    },
  };
})();
