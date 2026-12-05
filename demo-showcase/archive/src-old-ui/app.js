/* Replica runtime. Every screen is the app's own rendered markup (captured per state);
   this file routes between them, composes the invoice / vendor / audit screens from their
   parts, and replays the interactions. Exposed as window.App for the demo animation. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");

  let SN = {};
  const has = (n) => Object.prototype.hasOwnProperty.call(SN, n);
  /** A fresh, detached copy of a captured <main>. */
  function snap(n) {
    if (!has(n)) return null;
    const t = document.createElement("template");
    t.innerHTML = SN[n];
    return t.content.firstElementChild;
  }

  async function load() {
    const b64 = $("#snapshots").textContent.trim();
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"));
    SN = JSON.parse(await new Response(stream).text());
  }

  /* ---------------- state ---------------- */
  const fresh = () => ({
    route: "/inbox",
    inbox: { view: "all", q: "" },
    inv: {},
    ven: { filter: "all", name: "Bureau Lemaire SA", tab: "ov", q: "" },
    audit: { chip: null, open: new Set(), closed: new Set(), all: false, actor: "" },
    acc: "0.85",
    set: "models",
    upload: { open: false, step: 0 },
    plan: null,
  });
  let S = fresh();
  const invState = (id) =>
    (S.inv[id] ||= { rtab: "checks", stab: "record", ftab: "fields", hl: null, zoom: 100, dec: null, undo: 0, ov: null, reason: "", err: "" });

  let ORDER = [];        // invoice ids in inbox order
  const VENDOR_OF = {};  // id -> vendor
  const ID_OF = {};      // vendor -> id
  let VNAMES = [];       // vendor names in vendor-master order
  const FILTERS = ["all", "flagged", "bank", "nim"];
  const CHIPS = ["ingested", "decided", "released", "blocked", "override", "settings", "vendor"];
  const SETTINGS = { "Models & privacy": "models", "Decision rules": "decision", Approvals: "approvals", "Vendor data source": "vendor", Retention: "retention", "Users & roles": "users", Integrations: "integrations" };

  function index() {
    const m = snap("inbox_all");
    $$("tbody a[href^='/invoices/']", m).forEach((a) => {
      const id = a.getAttribute("href").split("/")[2];
      if (!ORDER.includes(id)) ORDER.push(id);
      VENDOR_OF[id] = txt(a);
      ID_OF[txt(a)] = id;
    });
    VNAMES = vendorButtons(snap("ven_all_0")).map((b) => vendorName(b, Object.keys(ID_OF).concat(["DataForge GmbH"])));
  }

  /* ---------------- router ---------------- */
  function norm(p) {
    p = p.replace(/\/+$/, "") || "/";
    const m = p.match(/^\/invoices\/(inv-\d{3})/);
    if (m) return "/invoices/" + m[1];
    return ["/", "/inbox", "/vendors", "/audit", "/accuracy", "/settings", "/payment-run", "/pay-plan"].includes(p) ? p : "/inbox";
  }
  function go(p, { scroll = true } = {}) {
    if (p === "/upload") {
      go("/inbox");
      openUpload();
      return;
    }
    if (p === "/demo") {
      window.Tour && window.Tour.start(0);
      return;
    }
    S.route = norm(p);
    if (S.route !== "/inbox") S.upload.open = false;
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
  function render() {
    const r = S.route;
    let m;
    if (r === "/") m = snap("overview");
    else if (r === "/inbox") m = renderInbox();
    else if (r.startsWith("/invoices/")) m = renderInvoice(r.split("/")[2]);
    else if (r === "/vendors") m = renderVendors();
    else if (r === "/audit") m = renderAudit();
    else if (r === "/accuracy") m = snap("acc_" + S.acc);
    else if (r === "/settings") m = snap("settings_" + S.set);
    else if (r === "/payment-run") m = snap("payrun");
    else if (r === "/pay-plan") m = window.Plan.render();
    $("#shell > main").replaceWith(m);
    setNav(r);
    renderUpload();
    document.dispatchEvent(new CustomEvent("app:render"));
  }

  const NAV_ON = "bg-hover font-medium text-ink shadow-[inset_0_0_0_1px_rgba(23,23,23,0.06)]".split(" ");
  function setNav(r) {
    const section = r.startsWith("/invoices/") ? "/inbox" : r;
    $$("header nav a").forEach((a) => {
      const on = a.getAttribute("href") === section;
      NAV_ON.forEach((c) => a.classList.toggle(c, on));
      a.classList.toggle("text-muted", !on);
      on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
    });
  }

  /* ---------------- inbox ---------------- */
  function renderInbox() {
    const m = snap("inbox_" + S.inbox.view);
    const q = $("#q", m);
    if (q) q.setAttribute("value", S.inbox.q);
    filterInbox(m);
    return m;
  }
  function filterInbox(m) {
    const q = S.inbox.q.trim().toLowerCase();
    $$("tbody tr", m).forEach((tr) => (tr.style.display = !q || txt(tr).toLowerCase().includes(q) ? "" : "none"));
  }

  /* ---------------- upload (merged into the inbox) ---------------- */
  let upTimer = null;
  function openUpload() {
    S.upload.open = true;
    if (!upTimer) S.upload.step = 0;
    renderUpload();
  }
  function closeUpload() {
    S.upload.open = false;
    clearInterval(upTimer);
    upTimer = null;
    S.upload.step = 0;
    renderUpload();
  }
  function runUpload() {
    clearInterval(upTimer);
    S.upload.step = 1;
    renderUpload();
    upTimer = setInterval(() => {
      if (S.upload.step >= 7) {
        clearInterval(upTimer);
        upTimer = null;
        return;
      }
      S.upload.step++;
      renderUpload();
    }, 850);
  }
  function renderUpload() {
    let ov = $("#up-modal");
    if (!S.upload.open || S.route !== "/inbox") {
      if (ov) ov.remove();
      return;
    }
    if (!ov) {
      ov = document.createElement("div");
      ov.id = "up-modal";
      ov.innerHTML =
        '<div class="up-back" data-up-close="1"></div><div class="up-card" role="dialog" aria-modal="true" aria-labelledby="up-h">' +
        '<div class="up-head"><div><h2 id="up-h">Upload invoices</h2><p>Added to this inbox as soon as they are decided.</p></div>' +
        '<button type="button" class="up-x" data-up-close="1" aria-label="Close upload">' +
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>' +
        '<div class="up-body"></div></div>';
      document.body.appendChild(ov);
    }
    const m = snap("upload_" + S.upload.step);
    const col = m.querySelector(":scope > div.items-start > div");
    const body = $(".up-body", ov);
    const keep = body.scrollTop;
    body.replaceChildren(...col.children);
    body.scrollTop = keep;
    document.dispatchEvent(new CustomEvent("app:render"));
  }

  /* ---------------- invoice detail ---------------- */
  const grid = (m) => m.querySelector(":scope > div.grid");
  const docCol = (m) => grid(m).children[0];
  const rightCol = (m) => grid(m).children[1];

  function renderInvoice(id) {
    const st = invState(id);
    const base = snap("invd_" + id) || snap("invd_inv-001");
    const lemaire = id === "inv-002";

    // Left: the document (zoom, field highlight, stamp).
    let docSrc = null;
    if (st.dec === "rejected" && lemaire) docSrc = snap("inv_rejected");
    else if (st.dec === "released" && id === "inv-001") docSrc = snap("inv1_released");
    else if (st.hl != null && lemaire) docSrc = snap("inv_fields_hl" + st.hl);
    else if (st.zoom !== 100 && lemaire) docSrc = snap("inv_zoom" + st.zoom);
    if (docSrc) docCol(base).replaceWith(docCol(docSrc));
    else if (st.dec === "rejected" || st.dec === "released") addStamp(base, st.dec);

    // Right: tabs, the open panel, the decision.
    const R = rightCol(base);
    const fieldsSnap = () => snap(st.hl != null && lemaire ? "inv_fields_hl" + st.hl : "invd_" + id + "_fields");
    if (st.rtab === "fields") {
      const f = snap("invd_" + id + "_fields");
      if (f) $("[role=tablist]", R).replaceWith($("[role=tablist]", rightCol(f)));
      const p = st.ftab === "json" ? snap("invd_" + id + "_json") : fieldsSnap();
      if (p) $(":scope > [role=tabpanel]", R).replaceWith($(":scope > [role=tabpanel]", rightCol(p)));
      if (st.ftab === "fields" && st.hl != null && !lemaire) {
        const b = $$("[role=tabpanel] button[aria-pressed]", R)[st.hl];
        if (b) {
          b.setAttribute("aria-pressed", "true");
          b.classList.replace("bg-white", "bg-[rgba(23,23,23,0.10)]");
        }
      }
    } else if (st.stab === "file") {
      const p = snap("invd_" + id + "_file");
      if (p) $(":scope > [role=tabpanel]", R).replaceWith($(":scope > [role=tabpanel]", rightCol(p)));
    }
    if (st.dec) $("section[aria-labelledby=dec-h]", R).replaceWith(decisionSection(id, st));
    if (st.ov) base.appendChild(overrideDialog(id, st));
    // The failed IBAN check: open it, and the IBANs on the paper turn red.
    const d = ibanDetails(base);
    if (d && st.ibanOpen) d.open = true;
    ibanAlert(base, !!(d && st.ibanOpen));
    return base;
  }

  const ibanDetails = (m) => $$("section[aria-labelledby=chk-h] details", m).find((d) => /^IBAN matches/.test(txt($("summary", d))));
  /** Marks the IBAN printed on the paper and its "not the IBAN on file" note in red. */
  function ibanAlert(m, on) {
    const art = $("article", m);
    if (!art) return;
    $$("span", art).forEach((sp) => {
      const t = txt(sp);
      const iban = !sp.children.length && /^[A-Z]{2}\d{2}( ?\d{4}){4} ?\d$/.test(t.replace(/\s+/g, " "));
      const note = sp.getAttribute("lang") === "en" && /IBAN on file/.test(t);
      if (iban || note) sp.classList.toggle("iban-alert", on);
    });
  }
  document.addEventListener(
    "toggle",
    (e) => {
      const d = e.target;
      if (!(d instanceof HTMLDetailsElement) || !S.route.startsWith("/invoices/")) return;
      const main = $("#shell > main");
      if (d !== ibanDetails(main)) return;
      invState(S.route.split("/")[2]).ibanOpen = d.open;
      ibanAlert(main, d.open);
    },
    true
  );

  function addStamp(m, dec) {
    const src = docCol(snap(dec === "rejected" ? "inv_rejected" : "inv1_released"));
    const stamp = $("[aria-label^='Stamp']", src);
    const art = $("article", docCol(m));
    if (stamp && art) art.appendChild(stamp);
  }

  function nextOpen(id) {
    const i = ORDER.indexOf(id);
    for (let k = 1; k < ORDER.length; k++) {
      const n = ORDER[(i + k) % ORDER.length];
      const m = snap("invd_" + n);
      if (m && $("section[aria-labelledby=dec-h] h2", m) && txt($("section[aria-labelledby=dec-h] h2", m)) === "Recommendation" && !(S.inv[n] && S.inv[n].dec)) return n;
    }
    return null;
  }

  function decisionSection(id, st) {
    let src;
    if (st.dec === "rejected") src = snap("inv_rejected");
    else src = snap("inv1_released");
    const sec = $("section[aria-labelledby=dec-h]", rightCol(src));
    if (st.dec === "lead") {
      const word = $("[role=status] > div", sec);
      word.textContent = "With AP lead";
      word.style.color = "#171717";
      $("[role=status] > div:nth-child(2)", sec).textContent = "sent at 10:43 · waiting for approval";
      const quote = document.createElement("div");
      quote.className = "mt-1 text-[13px] leading-5 text-body";
      quote.textContent = "“" + st.reason + "”";
      $("[role=status]", sec).appendChild(quote);
    }
    // "Next: <vendor>" button
    const nb = $$("button", sec).find((b) => txt(b).startsWith("Next:"));
    const n = nextOpen(id);
    if (nb) {
      if (!n) nb.remove();
      else {
        nb.dataset.next = n;
        const tn = [...nb.childNodes].find((c) => c.nodeType === 3 && c.textContent.includes("Next"));
        if (tn) tn.textContent = "Next: " + VENDOR_OF[n];
      }
    }
    const quiet = $$("button", sec).pop();
    if (quiet && st.undo > 0) quiet.textContent = "Undo · " + st.undo + " s";
    else if (quiet) quiet.textContent = "Reopen";
    return sec;
  }

  function overrideDialog(id, st) {
    const m = snap("inv_override");
    const dlg = m.lastElementChild;
    const ta = $("textarea", dlg);
    if (ta) ta.textContent = st.reason;
    if (st.err) {
      const e = document.createElement("div");
      e.setAttribute("role", "alert");
      e.className = "mt-2 text-[13px] text-[#b42318]";
      e.textContent = st.err;
      ta.parentElement.appendChild(e);
    }
    return dlg;
  }

  let undoTimer = null;
  function decide(id, dec) {
    const st = invState(id);
    Object.assign(st, { dec, undo: 5, ov: null, err: "" });
    clearInterval(undoTimer);
    undoTimer = setInterval(() => {
      st.undo--;
      if (S.route !== "/invoices/" + id) return;
      const sec = $("main section[aria-labelledby=dec-h]");
      const q = sec && $$("button", sec).pop();
      if (st.undo <= 0) {
        clearInterval(undoTimer);
        if (q) q.textContent = "Reopen";
      } else if (q) q.textContent = "Undo · " + st.undo + " s";
    }, 1000);
    render();
  }

  /* ---------------- vendors ---------------- */
  const vendorButtons = (m) => $$("section[aria-labelledby=vl-title] ul > li > button", m);
  const vendorName = (b, names) => (names || VNAMES).find((n) => txt(b).startsWith(n)) || txt(b);
  function renderVendors() {
    const V = S.ven;
    const list = vendorButtons(snap("ven_" + V.filter + "_0")).map((b) => vendorName(b));
    let i = list.indexOf(V.name);
    if (i < 0) {
      i = 0;
      V.name = list[0];
      V.tab = "ov";
    }
    const m = snap("ven_" + V.filter + "_" + i);
    if (V.tab !== "ov") {
      const t = snap("ven_all_" + VNAMES.indexOf(V.name) + "_" + V.tab);
      if (t) $("section[aria-label='Vendor record']", m).replaceWith($("section[aria-label='Vendor record']", t));
    }
    const q = $("section[aria-labelledby=vl-title] input", m);
    if (q) q.setAttribute("value", V.q);
    filterVendors(m);
    return m;
  }
  function filterVendors(m) {
    const q = S.ven.q.trim().toLowerCase();
    $$("section[aria-labelledby=vl-title] ul > li", m).forEach((li) => (li.style.display = !q || txt(li).toLowerCase().includes(q) ? "" : "none"));
  }

  /* ---------------- audit ---------------- */
  const rowKey = (li) => txt(li.firstElementChild);
  function renderAudit() {
    const A = S.audit;
    const m = snap(A.chip ? "audit_f_" + A.chip : A.all ? "audit_expanded" : "audit");
    const ex = new Map($$("li", snap("audit_expanded")).filter((li) => li.children.length > 1).map((li) => [rowKey(li), li]));
    $$("li", m).forEach((li) => {
      const k = rowKey(li);
      if (li.children.length > 1) {
        if (A.closed.has(k) && !A.all) {
          li.lastElementChild.remove();
          const b = $("button[aria-expanded]", li);
          if (b) {
            b.setAttribute("aria-expanded", "false");
            const svg = $("svg", b);
            if (svg) svg.style.transform = "rotate(0deg)";
          }
        }
        return;
      }
      if ((A.all || A.open.has(k)) && ex.has(k)) li.replaceWith(ex.get(k).cloneNode(true));
    });
    const eb = $$("button", m).find((b) => /^(Expand|Collapse) all$/.test(txt(b)));
    if (eb) eb.textContent = A.all ? "Collapse all" : "Expand all";
    const sel = $("select", m);
    if (sel && A.actor) {
      $$("option", sel).forEach((o) => (o.selected = o.value === A.actor || o.textContent === A.actor));
      const who = sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : "";
      $$("li", m).forEach((li) => {
        if (!li.firstElementChild || li.firstElementChild.tagName !== "DIV") return;
        if (!txt(li.firstElementChild).includes(who)) li.style.display = "none";
      });
    }
    return m;
  }

  /* ---------------- clicks ---------------- */
  const btnText = (b) => txt(b);
  function onClick(e) {
    const t = e.target;
    if (t.closest("[data-up-close]")) return closeUpload();
    if (t.closest("[data-upload]")) return openUpload();
    if (t.closest("#up-modal button") && /sample|Choose files/.test(txt(t.closest("button")))) return runUpload();

    const a = t.closest("a[href]");
    if (a) {
      const h = a.getAttribute("href");
      if (h.startsWith("/")) {
        e.preventDefault();
        if (t.closest("#up-modal")) closeUpload();
        go(h);
      }
      return;
    }
    const b = t.closest("main button, main summary");
    const r = S.route;

    if (r === "/inbox") {
      if (b && b.closest("[aria-label='Saved views']")) {
        S.inbox.view = ["all", "pay", "review", "dontpay"][$$("button", b.parentElement).indexOf(b)];
        return render();
      }
      const tr = t.closest("main tbody tr");
      const link = tr && $("a[href]", tr);
      if (link) return go(link.getAttribute("href"));
      return;
    }

    if (r.startsWith("/invoices/") && b) {
      const id = r.split("/")[2];
      const st = invState(id);
      const label = btnText(b);
      if (b.closest("[aria-label='Invoice details']")) {
        st.rtab = label.startsWith("Checks") ? "checks" : "fields";
        return render();
      }
      if (b.closest("[aria-label='Show extracted data as']")) {
        st.ftab = label === "JSON" ? "json" : "fields";
        return render();
      }
      if (b.closest("[role=tabpanel][aria-label=Fields]") && b.hasAttribute("aria-pressed")) {
        const i = $$("[role=tabpanel][aria-label=Fields] button[aria-pressed]").indexOf(b);
        st.hl = st.hl === i ? null : i;
        return render();
      }
      if (b.closest("section[aria-labelledby=chk-h]") && /^(Record|File)/.test(label)) {
        st.stab = label.startsWith("File") ? "file" : "record";
        return render();
      }
      if (/^(100|125|150)%$/.test(label)) {
        st.zoom = parseInt(label, 10);
        return render();
      }
      if (label === "Previous" || label === "Next") {
        const i = ORDER.indexOf(id) + (label === "Next" ? 1 : -1);
        if (ORDER[i]) go("/invoices/" + ORDER[i]);
        return;
      }
      if (label === "Copy JSON") {
        const pre = $("main pre");
        try {
          navigator.clipboard.writeText(pre.textContent);
        } catch (_) {}
        b.textContent = "Copied";
        setTimeout(() => (b.textContent = "Copy JSON"), 1600);
        return;
      }
      if (b.closest("[role=dialog]")) {
        if (label === "Cancel") {
          st.ov = null;
          st.err = "";
          return render();
        }
        if (b.type === "submit" || /AP lead|Release|Reject/.test(label)) {
          e.preventDefault();
          const r2 = st.reason.trim();
          if (r2.length < 10) {
            st.err = r2.length
              ? "Add a bit more: at least 10 characters, so the AP lead and auditors can follow your reasoning."
              : "Write a reason before you go against the recommendation.";
            return render();
          }
          return decide(id, st.ov === "released" && /AP lead/.test(label) ? "lead" : st.ov);
        }
        return;
      }
      if (b.closest("section[aria-labelledby=dec-h]")) {
        if (label === "Reject") return decide(id, "rejected");
        if (label === "Release payment" || label === "Confirm fields") return decide(id, "released");
        if (/^(Release anyway|Release without confirming|Reject instead)$/.test(label)) {
          const action = label.startsWith("Reject") ? "rejected" : "released";
          if (id === "inv-002") {
            Object.assign(st, { ov: action, reason: "", err: "" });
            return render();
          }
          return decide(id, action);
        }
        if (b.dataset.next) return go("/invoices/" + b.dataset.next);
        if (/^(Undo|Reopen)/.test(label) && st.dec) {
          Object.assign(st, { dec: null, undo: 0 });
          clearInterval(undoTimer);
          return render();
        }
      }
      return;
    }

    if (r === "/vendors" && b) {
      const V = S.ven;
      if (b.closest("[aria-label='Filter vendors']")) {
        V.filter = FILTERS[$$("button", b.parentElement).indexOf(b)];
        return render();
      }
      if (b.closest("section[aria-labelledby=vl-title] li") && b.parentElement.tagName === "LI") {
        V.name = vendorName(b);
        V.tab = "ov";
        return render();
      }
      if (b.getAttribute("role") === "tab") {
        const l = btnText(b);
        V.tab = l.startsWith("Bank") ? "bank" : l.startsWith("POs") ? "pos" : l.startsWith("Invoices") ? "inv" : "ov";
        return render();
      }
      return;
    }

    if (r === "/audit" && b) {
      const A = S.audit;
      const chips = $$("main button[aria-pressed]");
      if (chips.includes(b)) {
        const c = CHIPS[chips.indexOf(b)];
        A.chip = A.chip === c ? null : c;
        return render();
      }
      if (/^(Expand|Collapse) all$/.test(btnText(b))) {
        A.all = !A.all;
        if (!A.all) A.open.clear();
        A.closed.clear();
        return render();
      }
      const li = b.closest("li");
      if (li && b.hasAttribute("aria-expanded")) {
        const k = rowKey(li);
        if (b.getAttribute("aria-expanded") === "true") {
          A.open.delete(k);
          A.closed.add(k);
          A.all = false;
        } else {
          A.open.add(k);
          A.closed.delete(k);
        }
        return render();
      }
      return;
    }

    if (r === "/accuracy" && b && /^0\.\d\d$/.test(btnText(b))) {
      S.acc = btnText(b);
      return render();
    }
    if (r === "/settings" && b && SETTINGS[btnText(b)]) {
      S.set = SETTINGS[btnText(b)];
      return render();
    }
  }

  function onInput(e) {
    const t = e.target;
    if (S.route === "/inbox" && t.id === "q") {
      S.inbox.q = t.value;
      filterInbox($("#shell > main"));
    } else if (S.route === "/vendors" && t.closest("section[aria-labelledby=vl-title]")) {
      S.ven.q = t.value;
      filterVendors($("#shell > main"));
    } else if (t.tagName === "TEXTAREA" && t.closest("[role=dialog]")) {
      const st = invState(S.route.split("/")[2]);
      st.reason = t.value;
    } else if (S.route === "/audit" && t.tagName === "SELECT") {
      S.audit.actor = t.value;
      render();
    }
  }

  async function boot() {
    await load();
    index();
    document.addEventListener("click", onClick);
    document.addEventListener("input", onInput);
    document.addEventListener("change", (e) => e.target.tagName === "SELECT" && onInput(e));
    document.addEventListener("submit", (e) => e.preventDefault());
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && S.upload.open && !(window.Tour && window.Tour.active)) closeUpload();
    });
    const h = location.hash.slice(1);
    go(h && !/^demo/.test(h) ? h : "/inbox");
    document.dispatchEvent(new CustomEvent("app:ready"));
  }

  window.App = {
    get S() {
      return S;
    },
    go,
    render,
    reset() {
      clearInterval(undoTimer);
      clearInterval(upTimer);
      upTimer = null;
      S = fresh();
      $("#up-modal") && $("#up-modal").remove();
    },
    inv: (id, patch) => Object.assign(invState(id), patch || {}),
    openUpload,
    closeUpload,
    runUpload,
    ready: false,
  };
  document.addEventListener("app:ready", () => (window.App.ready = true));
  boot();
})();
