/* Replica runtime. Every screen is the app's own rendered markup, captured per state from the
   running web app; this file routes between them and replays the clicks that change state.
   Exposed as window.App for the demo animation. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");

  let SN = {};
  let ORDER = [];
  let VENDORS = [];
  let IMGS = {};
  const has = (n) => Object.prototype.hasOwnProperty.call(SN, n);
  /** A fresh, detached copy of a captured <main>, its images filled in. */
  function snap(n) {
    if (!has(n)) return null;
    const t = document.createElement("template");
    t.innerHTML = SN[n];
    const m = t.content.firstElementChild;
    $$("img[data-img]", m).forEach((im) => {
      const src = IMGS[im.dataset.img];
      if (src) im.src = src;
    });
    return m;
  }

  async function load() {
    const b64 = $("#snapshots").textContent.trim();
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"));
    const d = JSON.parse(await new Response(stream).text());
    SN = d.screens;
    ORDER = d.order;
    VENDORS = d.vendors;
    IMGS = JSON.parse($("#images").textContent);
  }

  /* ---------------- state ---------------- */
  const DEMO = "doc-00aa7906af32";
  const fresh = () => ({
    route: "/inbox",
    inbox: { view: "all", q: "", grouped: false },
    inv: {},
    ven: { filter: "with", i: null, pay: false },
    set: "payment",
    oscar: null, // the assistant panel: null (closed) | "open" | "pay" | "iban" | "payiban" (the questions asked)
    dec: null, // the demo invoice's decision: null | "blocked" | "released"
    pp: { sched: null }, // the Pay plan: a row (or "all", this week's) scheduled
  });
  let S = fresh();
  const invState = (id) => (S.inv[id] ||= { view: "standard", panel: "fields", sel: null, risk: false });
  const captured = (id) => has(`inv_${id}_standard_fields`);
  const CAPTURED = () => ORDER.filter(captured).concat(captured(DEMO) && !ORDER.includes(DEMO) ? [DEMO] : []);

  /* ---------------- router ---------------- */
  const ROUTES = ["/overview", "/inbox", "/pay-plan", "/vendors", "/audit", "/accuracy", "/settings"];
  function norm(p) {
    p = (p || "").replace(/[?#].*$/, "").replace(/\/+$/, "") || "/inbox";
    const m = p.match(/^\/invoices\/(doc-[0-9a-f]+)$/);
    if (m && captured(m[1])) return p;
    return ROUTES.includes(p) ? p : "/inbox";
  }
  function go(p, { scroll = true } = {}) {
    S.route = norm(p);
    // Oscar is captured on the demo invoice only; leaving it closes the panel.
    if (S.route !== "/invoices/" + DEMO) S.oscar = null;
    if (location.hash !== "#" + S.route && !/^#demo/.test(location.hash)) history.replaceState(null, "", "#" + S.route);
    render();
    if (scroll) window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", () => {
    const h = location.hash.slice(1);
    if (/^demo/.test(h)) return;
    if (h && norm(h) !== S.route) go(h);
  });

  /* ---------------- render ---------------- */
  function screenFor(r) {
    if (r.startsWith("/invoices/")) return invScreen(r.split("/")[2]);
    if (r === "/overview") return "overview";
    if (r === "/pay-plan") {
      const { sched } = S.pp;
      return sched != null && has(`payplan_sched_${sched}`) ? `payplan_sched_${sched}` : "payplan";
    }
    if (r === "/accuracy") return "accuracy";
    if (r === "/audit") return S.dec && has("audit_" + S.dec) ? "audit_" + S.dec : "audit_empty";
    if (r === "/settings") return "settings_" + S.set;
    if (r === "/vendors") {
      if (S.ven.i != null) return `vendor_${S.ven.i}${S.ven.pay && has(`vendor_${S.ven.i}_pay`) ? "_pay" : ""}`;
      return "vendors_" + S.ven.filter;
    }
    return S.inbox.grouped && S.inbox.view === "all" ? "inbox_grouped" : "inbox_" + S.inbox.view;
  }
  function invScreen(id) {
    const st = invState(id);
    const base = `inv_${id}`;
    if (introFor === id && has(`${base}_intro`)) return `${base}_intro`;
    let view = st.view;
    if (!has(`${base}_${view}_fields`)) view = "standard";
    if (id === DEMO && st.sel && view === "standard" && st.panel === "fields" && !S.dec && has(`${base}_sel_${st.sel}`)) return `${base}_sel_${st.sel}`;
    if (id === DEMO && S.dec && has(`${base}_${view}_${st.panel}_${S.dec}`)) return `${base}_${view}_${st.panel}_${S.dec}`;
    if (st.risk && !S.dec && has(`${base}_${view}_${st.panel}_risk`)) return `${base}_${view}_${st.panel}_risk`;
    return `${base}_${view}_${st.panel}`;
  }

  /* ---------------- opening an invoice: photo → straightened → standardized ----------------
     A port of the web app's DocIntro: the phone photo, the page found in it and pulled flat,
     the values read lighting up, then each value flying to its place on the standard sheet. */
  let introFor = null;
  let introDone = Promise.resolve();
  const IT = {
    scan: [0, 800], dim: [250, 800], mark: [450, 950], warp: [950, 1900], outside: [950, 1450], outline: [1650, 1900],
    pageIn: [1850, 2100], boxes: 2050, boxStep: 35,
    standard: 2750, fly: 750, flyStep: 22, stageOut: [2750, 3250], sheetIn: [3050, 3500], chipsOut: [3400, 3600], done: 3650,
  };
  const clamp = (x) => Math.min(1, Math.max(0, x));
  const prog = (t, [a, b]) => clamp((t - a) / (b - a));
  const inOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
  const outE = (x) => 1 - (1 - x) ** 3;
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  function homography(src, dst) {
    const A = [];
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
  const matrix3d = (h) => `matrix3d(${h[0]},${h[3]},0,${h[6]},${h[1]},${h[4]},0,${h[7]},0,0,1,0,${h[2]},${h[5]},0,${h[8]})`;

  /** Marks one of the Photo / Straightened / Standardized buttons as the current one. */
  function setStepper(m, label) {
    const bs = $$("[aria-label='Show the document as'] button", m);
    const on = bs.find((b) => b.getAttribute("aria-pressed") === "true");
    const to = bs.find((b) => txt(b) === label);
    if (!on || !to || on === to) return;
    const c = on.className;
    on.className = to.className;
    to.className = c;
    on.setAttribute("aria-pressed", "false");
    to.setAttribute("aria-pressed", "true");
  }

  function playIntro(m, speed = 0.8) {
    const wrap = $("[data-intro]", m);
    if (!wrap) return Promise.resolve();
    const d = JSON.parse(wrap.dataset.intro);
    const stage = wrap.children[1];
    const layer = stage.firstElementChild;
    const base = $("img", layer);
    const scan = $(":scope > div", layer);
    const outline = $("svg", layer);
    const page = stage.lastElementChild;
    const sheet = wrap.children[0];
    const host = wrap.lastElementChild;
    return new Promise((done) => {
      const run = () => {
        if (!wrap.isConnected) return done();
        const W = stage.clientWidth;
        const Hs = W * d.shapeA;
        const sx = stage.offsetLeft;
        const sy = stage.offsetTop;
        const Wp = W;
        const Hp = W * d.photoA;
        const q = d.quad.map(([x, y]) => [x * Wp, y * Hp]);
        const fit = Math.min(1, d.shapeA / d.photoA) * 0.94;
        const ox = (W - Wp * fit) / 2;
        const oy = (Hs - Hp * fit) / 2;
        const q0 = q.map(([x, y]) => [ox + x * fit, oy + y * fit]);
        const q1 = [[0, 0], [W, 0], [W, Hs], [0, Hs]];
        const warpAt = (t) => matrix3d(homography(q, q.map((_, i) => lerp(q0[i], q1[i], t))));
        Object.assign(layer.style, { width: Wp + "px", height: Hp + "px", transform: warpAt(0), opacity: "1" });
        const els = d.chips.map((c) => {
          const el = document.createElement("div");
          Object.assign(el.style, {
            position: "absolute",
            left: sx + c.l * W + "px",
            top: sy + c.t * Hs + "px",
            width: c.w * W + "px",
            height: c.h * Hs + "px",
            borderRadius: "3px",
            boxSizing: "border-box",
            border: `1.5px solid ${c.bad ? "#b42318" : "#b45309"}`,
            background: c.bad ? "rgba(254,228,226,0.75)" : "rgba(253,230,138,0.55)",
            mixBlendMode: "multiply",
            opacity: "0",
            transform: "scale(1.25)",
          });
          host.appendChild(el);
          return el;
        });
        const end = IT.done;
        const t0 = performance.now();
        let paged = false;
        let flown = false;
        const frame = (now) => {
          if (!wrap.isConnected) return done();
          const t = Math.min(end, (now - t0) * speed);
          layer.style.transform = warpAt(inOut(prog(t, IT.warp)));
          const sc = prog(t, IT.scan);
          scan.style.top = sc * 100 + "%";
          scan.style.opacity = String(sc > 0 && sc < 1 ? 1 : 0);
          base.style.filter = `brightness(${1 - 0.45 * prog(t, IT.dim)}) saturate(${1 - 0.5 * prog(t, IT.dim)})`;
          base.style.opacity = String(1 - prog(t, IT.outside));
          const mk = outE(prog(t, IT.mark));
          outline.style.setProperty("--draw", String(1 - mk));
          outline.style.opacity = String(mk * (1 - prog(t, IT.outline)));
          page.style.opacity = String(prog(t, IT.pageIn));
          if (!paged && t >= IT.pageIn[0]) {
            paged = true;
            setStepper(m, "Straightened");
          }
          if (!flown) {
            els.forEach((el, i) => {
              const b = outE(clamp((t - IT.boxes - i * IT.boxStep) / 220));
              el.style.opacity = String(b);
              el.style.transform = `scale(${1.25 - 0.25 * b})`;
            });
          }
          // Each value flies to its place on the standard sheet, which fades in as the page goes.
          if (t >= IT.standard && !flown) {
            flown = true;
            setStepper(m, "Standardized");
            const wr = wrap.getBoundingClientRect();
            els.forEach((el, i) => {
              const c = d.chips[i];
              const to = c.k && $(`[data-sheet="${c.k}"]`, sheet);
              el.style.transform = "none";
              el.style.opacity = "1";
              if (!to) return;
              const r = to.getBoundingClientRect();
              el.animate(
                [
                  { left: el.style.left, top: el.style.top, width: el.style.width, height: el.style.height },
                  {
                    left: r.left - wr.left + "px",
                    top: r.top - wr.top + "px",
                    width: r.width + "px",
                    height: r.height + "px",
                    borderColor: c.bad ? "#b42318" : "rgba(180,83,9,0)",
                    background: c.bad ? "#fee4e2" : "#fde68a",
                  },
                ],
                { duration: IT.fly / speed, delay: (i * IT.flyStep) / speed, easing: "cubic-bezier(0.77, 0, 0.175, 1)", fill: "forwards" },
              );
            });
          }
          if (t >= IT.standard) {
            const o = inOut(prog(t, IT.stageOut));
            stage.style.opacity = String(1 - o);
            stage.style.transform = `scale(${1 - 0.04 * o})`;
            stage.style.filter = `blur(${o * 2}px)`;
            sheet.style.opacity = String(inOut(prog(t, IT.sheetIn)));
            host.style.opacity = String(1 - prog(t, IT.chipsOut));
          }
          if (t >= end) return done();
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      };
      Promise.all($$("img", stage).map((im) => im.decode().catch(() => {}))).then(run);
    });
  }

  /** Opens an invoice the way the app does: with the opening animation when it was captured. */
  function openInvoice(id) {
    if (!has(`inv_${id}_intro`)) return go("/invoices/" + id);
    introFor = id;
    go("/invoices/" + id);
    introFor = null;
    Object.assign(invState(id), { view: "standard", panel: "fields", sel: null, risk: false });
    introDone = playIntro($("#shell > main")).then(() => {
      if (S.route === "/invoices/" + id && $("#shell > main [data-intro]")) render();
    });
    return introDone;
  }

  function render() {
    const m = snap(screenFor(S.route));
    $("#shell > main").replaceWith(m);
    if (S.route === "/inbox") filterInbox(m);
    oscarPanel();
    setNav(S.route);
    document.dispatchEvent(new CustomEvent("app:render"));
  }

  /* The navigation's link styles, read from the captured sidebar (and the narrow-screen header):
     the current page's and any other's, per menu. */
  const navMenus = () => $$("#shell > aside nav[aria-label=Main], #shell > header nav[aria-label=Main]");
  const NAV = new Map();
  function setNav(r) {
    const section = r.startsWith("/invoices/") ? "/inbox" : r;
    navMenus().forEach((nav) => {
      const links = $$("a[href^='/']", nav);
      if (!NAV.has(nav)) {
        const on = links.find((a) => a.getAttribute("aria-current") === "page");
        const off = links.find((a) => a !== on && a.getAttribute("href") !== (on && on.getAttribute("href")));
        NAV.set(nav, { on: on ? on.className : "", off: off ? off.className : "" });
      }
      const c = NAV.get(nav);
      links.forEach((a) => {
        const on = a.getAttribute("href") === section;
        if (c.on && c.off) a.className = on ? c.on : c.off;
        on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
      });
    });
  }

  /* ---------------- inbox ---------------- */
  function filterInbox(m = $("#shell > main")) {
    const input = $("section[aria-label=Invoices] input[type=search]", m);
    if (input && input.value !== S.inbox.q) input.value = S.inbox.q;
    const q = S.inbox.q.trim().toLowerCase();
    $$("section[aria-label=Invoices] tbody tr", m).forEach((tr) => (tr.style.display = !q || txt(tr).toLowerCase().includes(q) ? "" : "none"));
  }

  /* ---------------- Oscar ----------------
     The assistant takes the sidebar's place, as in the app. Its answers are the app's own (the
     offline engine's), captured on the demo invoice: "Should I pay this?" and "Where is the IBAN on
     the page?". A question shows, Oscar thinks for a moment, then the answer rises in. */
  const OSCAR_W = "340px";
  let RAIL = null;
  let oscarDone = Promise.resolve();
  const OSCAR_NEXT = {
    open: { pay: "pay", iban: "iban" },
    pay: { pay: "pay", iban: "payiban" },
    iban: { iban: "iban", pay: "payiban" },
    payiban: { pay: "payiban", iban: "payiban" },
  };
  const logOf = (panel) => panel && $("[role=log]", panel);
  function oscarPanel() {
    const shell = $("#shell");
    const side = $(":scope > aside[aria-label=Sidebar]", shell);
    const cur = $(":scope > aside[aria-label=Oscar]", shell);
    if (RAIL == null) RAIL = shell.style.getPropertyValue("--rail") || "256px";
    if (!S.oscar) {
      if (cur) cur.remove();
      if (side) side.style.display = "";
      shell.style.setProperty("--rail", RAIL);
      return null;
    }
    if (side) side.style.display = "none";
    shell.style.setProperty("--rail", OSCAR_W);
    if (cur && cur.dataset.state === S.oscar) return cur;
    const panel = snap("oscar_" + S.oscar);
    panel.dataset.state = S.oscar;
    // Send was captured with an empty box (disabled); it comes on as soon as there is text, as in the app.
    const box = $("textarea", panel);
    const send = $("button[aria-label=Send]", panel);
    if (box && send) box.addEventListener("input", () => (send.disabled = !box.value.trim()));
    if (cur) {
      panel.style.animation = "none";
      cur.replaceWith(panel);
    } else shell.appendChild(panel);
    return panel;
  }
  /** Asks Oscar one of the captured questions ("pay" or "iban"); resolves once the answer is in. */
  function askOscar(kind) {
    const prev = S.oscar || "open";
    const next = (OSCAR_NEXT[prev] || {})[kind];
    if (S.route !== "/invoices/" + DEMO || !next || next === prev) return null;
    const before = prev === "open" ? 0 : logOf(snap("oscar_" + prev)).children.length;
    S.oscar = next;
    const panel = oscarPanel();
    const kids = [...logOf(panel).children].slice(before);
    const rise = (el, i = 0) =>
      el.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], {
        duration: 260,
        delay: i * 90,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "backwards",
      });
    // The question, then Oscar thinking (three dots), then the steps and the answer.
    kids.slice(1).forEach((k) => (k.style.display = "none"));
    if (kids[0]) rise(kids[0]);
    const dots = document.createElement("div");
    dots.setAttribute("aria-label", "Working");
    dots.style.cssText = "display:flex;gap:4px;padding:6px 0";
    for (let i = 0; i < 3; i++) {
      const d = document.createElement("span");
      d.style.cssText = "width:6px;height:6px;border-radius:50%;background:#a3a3a3";
      d.animate([{ opacity: 0.25 }, { opacity: 1 }, { opacity: 0.25 }], { duration: 900, delay: i * 150, iterations: Infinity });
      dots.appendChild(d);
    }
    logOf(panel).appendChild(dots);
    logOf(panel).scrollTop = logOf(panel).scrollHeight;
    oscarDone = new Promise((done) =>
      setTimeout(() => {
        dots.remove();
        kids.slice(1).forEach((k, i) => {
          k.style.display = "";
          rise(k, i);
        });
        if (logOf(panel)) logOf(panel).scrollTop = logOf(panel).scrollHeight;
        // Asked where the IBAN is, Oscar selects it on the page and in the field list.
        if (kind === "iban") {
          Object.assign(invState(DEMO), { view: "standard", panel: "fields", sel: "iban" });
          render();
        }
        setTimeout(done, 500);
      }, 1100),
    );
    return oscarDone;
  }
  /** Which captured question a typed or chip text is. */
  const oscarKind = (q) => (/iban/i.test(q) ? "iban" : /pay/i.test(q) ? "pay" : null);
  function onOscarClick(el) {
    const label = el.getAttribute("aria-label") || "";
    if (label === "Close Oscar") return (S.oscar = null), render();
    if (label === "New chat") return (S.oscar = "open"), render();
    const panel = el.closest("aside[aria-label=Oscar]");
    const q = label === "Send" ? $("textarea", panel).value : txt(el);
    const kind = oscarKind(q);
    if (!kind || !askOscar(kind)) flash(el);
    else if (label === "Send") $("textarea", panel).value = "";
  }
  function openOscar(el) {
    if (S.route !== "/invoices/" + DEMO) return flash(el);
    S.oscar = S.oscar || "open";
    render();
  }

  /* ---------------- clicks ---------------- */
  const VIEWS = { Standardized: "standard", Straightened: "page", Original: "page", Photo: "photo" };
  const SETTINGS = { "Payment details": "payment", "Decision rules": "rules", Approvals: "approvals", "Data set": "data", "Vendor data source": "vendor", Language: "language", "Users & roles": "users", Integrations: "integrations" };
  const INBOX_VIEWS = [["all", /^All/], ["pay", /^Pay\s*\d/], ["dontpay", /^Don.t pay/], ["wrong", /^Model wrong/]];
  const VEN_FILTERS = [["with", /^With invoices/], ["flagged", /^Flagged/], ["all", /^All \d/], ["unknown", /^Unknown vendors/]];

  function onClick(e) {
    // A click on the opening animation skips it, as in the app.
    if (e.target.closest("[data-intro]")) return render();
    const el = e.target.closest("a, button, [role=tab]");
    if (!el || !$("#shell").contains(el)) return;
    if (el.closest("#shell > aside[aria-label=Oscar]")) return onOscarClick(el);
    if (el.matches("aside[aria-label=Sidebar] button[aria-keyshortcuts]")) return openOscar(el);
    // The EN · DE · FR switch: this file carries the English screens only.
    if (el.closest("[role=group][aria-label=Language]")) {
      if (el.getAttribute("lang") !== "en") flash(el);
      return;
    }

    if (el.tagName === "A") {
      const href = el.getAttribute("href") || "";
      e.preventDefault();
      if (el.dataset.pdf) return;
      const p = href.replace(/[?#].*$/, "");
      if (p.startsWith("/invoices/")) {
        if (captured(p.split("/")[2])) openInvoice(p.split("/")[2]);
        else flash(el);
        return;
      }
      if (ROUTES.includes(p)) go(p);
      return;
    }

    const t = txt(el);
    const r = S.route;
    if (r === "/pay-plan") {
      // One thing at a time, as captured: a row scheduled, or all of this week's.
      const rows = $$("main .pp-list > li");
      const li = el.closest(".pp-list > li");
      const i = li ? rows.indexOf(li) : -1;
      if (i >= 0 && /^Schedule/.test(t)) return (S.pp = { sched: i }), render();
      if (/^Cancel( payment)?$/.test(t)) return (S.pp = { sched: null }), render();
      if (/^Schedule all/.test(t)) return (S.pp = { sched: "all" }), render();
      if (/^Schedule now$/.test(t)) {
        // A reminder: schedule the invoice it is about.
        const item = el.closest("li");
        const name = item && txt($("b", item) || item);
        const j = rows.findIndex((row) => name && name.startsWith(txt($(".pp-v", row))));
        if (j >= 0) return (S.pp = { sched: j }), render();
      }
      return;
    }
    if (r === "/inbox") {
      if (el.closest("[aria-label='Saved views']")) {
        const v = INBOX_VIEWS.find(([, re]) => re.test(t));
        if (v) S.inbox.view = v[0];
        return render();
      }
      if (/^Group by vendor/.test(t)) {
        S.inbox.grouped = !S.inbox.grouped;
        if (S.inbox.grouped) S.inbox.view = "all";
        return render();
      }
      return;
    }
    if (r.startsWith("/invoices/")) {
      const id = r.split("/")[2];
      const st = invState(id);
      if (VIEWS[t] && el.hasAttribute("aria-pressed")) {
        st.view = VIEWS[t];
        return render();
      }
      if (el.closest("section[aria-label='Invoice risk score']")) return (st.risk = !st.risk), render();
      if (/^Extracted fields$/.test(t)) return (st.panel = "fields"), render();
      if (/^Checks/.test(t)) return (st.panel = "checks"), render();
      if (/^(Previous|Next|Next invoice)$/.test(t)) {
        const list = CAPTURED();
        const i = list.indexOf(id);
        const j = i + (t === "Previous" ? -1 : 1);
        if (i >= 0 && j >= 0 && j < list.length) go("/invoices/" + list[j]);
        return;
      }
      if (id === DEMO) {
        if (/^Block/.test(t)) return (S.dec = "blocked"), render();
        if (/^Release anyway/.test(t)) return (S.dec = "released"), render();
        if (/^(Undo|Reopen)/.test(t)) return (S.dec = null), render();
        const label = el.getAttribute("aria-label") || "";
        if (/^UID[:,] .*Select it/.test(label)) {
          st.view = "standard";
          st.panel = "fields";
          st.sel = st.sel === "uid" ? null : "uid";
          return render();
        }
      }
      return;
    }
    if (r === "/vendors") {
      const f = VEN_FILTERS.find(([, re]) => re.test(t));
      if (f) {
        S.ven = { filter: f[0], i: null, pay: false };
        return render();
      }
      if (el.closest("[aria-label='Vendor record sections']")) {
        S.ven.pay = /^Past payments/.test(t);
        if (S.ven.i == null) S.ven.i = 0;
        return render();
      }
      const label = el.getAttribute("aria-label") || "";
      const i = VENDORS.findIndex((n) => label.startsWith(n + ", V-"));
      if (i >= 0) {
        S.ven.i = i;
        S.ven.pay = false;
        return render();
      }
      return;
    }
    if (r === "/settings" && SETTINGS[t]) {
      S.set = SETTINGS[t];
      return render();
    }
  }

  /** A link to an invoice this file does not carry: a short nudge instead of a dead click. */
  function flash(el) {
    el.animate([{ opacity: 1 }, { opacity: 0.4 }, { opacity: 1 }], { duration: 360 });
  }

  /* ---------------- boot ---------------- */
  load().then(() => {
    document.addEventListener("click", onClick);
    // Captured forms (Oscar's box) never submit: the click on their button is the action.
    document.addEventListener("submit", (e) => e.preventDefault());
    document.addEventListener("keydown", (e) => {
      const box = e.target.closest && e.target.closest("#shell > aside[aria-label=Oscar] textarea");
      if (box && e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        const kind = oscarKind(box.value);
        if (kind && askOscar(kind)) box.value = "";
        else flash(box);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (S.oscar) (S.oscar = null), render();
        else openOscar($("#shell > aside[aria-label=Sidebar] button[aria-keyshortcuts]"));
      } else if (e.key === "Escape" && S.oscar && !document.documentElement.classList.contains("t-on")) {
        S.oscar = null;
        render();
      }
    });
    document.addEventListener("input", (e) => {
      if (S.route === "/inbox" && e.target.matches("section[aria-label=Invoices] input[type=search]")) {
        S.inbox.q = e.target.value;
        filterInbox();
      }
    });
    const h = location.hash.slice(1);
    go(/^demo/.test(h) || !h ? "/inbox" : h);
    window.App.ready = true;
    document.dispatchEvent(new CustomEvent("app:ready"));
  });

  window.App = {
    ready: false,
    DEMO,
    get S() {
      return S;
    },
    go,
    openInvoice,
    /** Resolves when the last opening animation has reached the straightened page. */
    get oscarDone() {
      return oscarDone;
    },
    get introDone() {
      return introDone;
    },
    /** Back to a clean state (no decisions, default views), staying on the page that is shown. */
    reset() {
      const route = S.route;
      S = fresh();
      S.route = route;
    },
    inv(id, o) {
      Object.assign(invState(id), o);
    },
    setQuery(q) {
      S.inbox.q = q;
      filterInbox();
    },
  };
})();
