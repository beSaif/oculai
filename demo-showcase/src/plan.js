/* Pay plan: a budget-aware priority queue (new page, only in this file).
   Takes the invoices the checks cleared, scores each one from its due date and amount,
   then gives it a pay day: the latest business day that is still on time and still has budget.
   Highest priority picks its week first. Exposed as window.Plan; app.js renders it at /pay-plan. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  /* ---------------- data (as in the inbox) ---------------- */
  const TODAY = new Date(2026, 11, 4); // Fri 4 Dec 2026, the app's "today"
  const EUR_CHF = 0.94;
  const INV = [
    { id: "inv-012", v: "Bürobedarf Meier AG", no: "4471", due: "2026-12-31", cur: "CHF", amt: 412.3, d: "pay", why: "6 of 6 checks pass" },
    { id: "inv-010", v: "DataForge GmbH", no: "DF-0042", due: "2026-12-09", cur: "EUR", amt: 18900, d: "stop", why: "Unknown vendor, no PO" },
    { id: "inv-009", v: "CleanTeam Basel GmbH", no: "CT-11-2026", due: "2026-12-15", cur: "CHF", amt: 2160, d: "pay", why: "6 of 6 checks pass" },
    { id: "inv-007", v: "Garage Rossi SA", no: "R-559", due: "2026-12-29", cur: "CHF", amt: 742.5, d: "review", why: "Total read below 0.85" },
    { id: "inv-006", v: "Swisscom (Schweiz) AG", no: "7310-2211-48", due: "2026-12-30", cur: "CHF", amt: 1289.4, d: "pay", why: "All checks pass" },
    { id: "inv-005", v: "Alpenfrisch GmbH", no: "2026-3307", due: "2026-12-10", cur: "CHF", amt: 3540, d: "stop", why: "18% over the PO" },
    { id: "inv-003", v: "Tipografia Ticino Sagl", no: "FT 2026/118", due: "2026-12-03", cur: "CHF", amt: 980, d: "stop", why: "Already paid on 12 Nov" },
    { id: "inv-002", v: "Bureau Lemaire SA", no: "F-7781", due: "2026-12-05", cur: "CHF", amt: 12400, d: "stop", why: "IBAN differs from vendor record" },
    { id: "inv-001", v: "Müller Elektro AG", no: "RE-2026-0412", due: "2026-12-20", cur: "CHF", amt: 4872.35, d: "pay", why: "6 of 6 checks pass" },
    { id: "inv-004", v: "Nordic Cloud Ltd", no: "INV-55021", due: "2026-12-31", cur: "EUR", amt: 2150, d: "pay", why: "All checks pass" },
    { id: "inv-008", v: "Imprimerie Vaudoise SA", no: "22871", due: "2026-12-27", cur: "CHF", amt: 6215, d: "stop", why: "PDF edited after it was issued" },
    { id: "inv-011", v: "Hotel Les Trois Rois", no: "88412", due: "2026-12-22", cur: "CHF", amt: 3120.8, d: "pay", why: "Total off by CHF 0.05, inside tolerance" },
  ];
  const HOLIDAYS = new Set(["2026-12-25", "2027-01-01"]);
  const WEEKS = [
    { start: "2026-12-07", label: "7–11 Dec" },
    { start: "2026-12-14", label: "14–18 Dec" },
    { start: "2026-12-21", label: "21–24 Dec" },
    { start: "2026-12-28", label: "28–31 Dec" },
  ];

  /* ---------------- dates & money ---------------- */
  const D = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const add = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const days = (a, b) => Math.round((b - a) / 864e5);
  const isBiz = (d) => d.getDay() > 0 && d.getDay() < 6 && !HOLIDAYS.has(iso(d));
  const prevBiz = (d, n = 1) => {
    let x = d;
    while (n > 0) {
      x = add(x, -1);
      if (isBiz(x)) n--;
    }
    return x;
  };
  const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fd = (d) => `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]}`;
  const fdd = (d) => `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
  const money = (n, cur = "CHF") =>
    `${cur} ${n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, "'")}`;
  const rel = (d) => {
    const n = days(TODAY, d);
    if (n <= 0) return "today";
    if (n === 1) return "tomorrow";
    if (n < 7) return `in ${n} days`;
    const w = n / 7;
    if (Number.isInteger(w)) return `in ${w} week${w > 1 ? "s" : ""}`;
    return `in ${n} days`;
  };
  const inWeeks = (d) => {
    const n = days(TODAY, d);
    if (n < 7) return rel(d);
    const w = Math.round(n / 7);
    return `in ${w} week${w > 1 ? "s" : ""}`;
  };

  /* ---------------- state (lives in App.S, so App.reset() resets it) ---------------- */
  const fresh = () => ({
    monthly: 15000,
    weekly: [2500, 5000, 3500, 4000],
    wDue: 70, // % weight of the due date; the amount gets the rest
    lead: 2, // reminder, business days before the pay day
    sched: {}, // id -> iso pay day
    open: {}, // id -> reasoning shown
    pop: null, // calendar: payment whose card is open
    draft: null, // calendar: day picked in that card, not saved yet
    ghosts: true, // calendar: show suggestions too
  });
  const P = () => (window.App.S.plan ||= fresh());

  /* ---------------- which invoices are acceptable ---------------- */
  function verdict(inv) {
    const st = window.App.S.inv[inv.id];
    const dec = st && st.dec;
    if (dec === "rejected") return { ok: false, why: "You rejected it" };
    if (dec === "lead") return { ok: false, why: "Waiting for the AP lead" };
    if (dec === "released") return { ok: true, why: inv.d === "pay" ? inv.why + ", released by you" : "You confirmed it after review" };
    if (inv.d === "pay") return { ok: true, why: inv.why };
    return { ok: false, why: inv.d === "review" ? "Needs review: " + inv.why.toLowerCase() : "Don’t pay: " + inv.why.charAt(0).toLowerCase() + inv.why.slice(1) };
  }

  /* ---------------- the planner ---------------- */
  function plan() {
    const p = P();
    const w = p.wDue / 100;
    const acc = [];
    const out = [];
    for (const inv of INV) {
      const v = verdict(inv);
      if (!v.ok) {
        out.push({ ...inv, reason: v.why });
        continue;
      }
      const due = D(inv.due);
      const chf = inv.cur === "CHF" ? inv.amt : Math.round(inv.amt * EUR_CHF * 100) / 100;
      acc.push({ ...inv, ok: v.why, dueD: due, chf, left: days(TODAY, due), latest: prevBiz(due) });
    }
    const maxChf = Math.max(...acc.map((x) => x.chf), 1);
    for (const x of acc) {
      x.urg = Math.min(1, Math.max(0, 1 - x.left / 30));
      x.size = x.chf / maxChf;
      x.score = Math.round(100 * (w * x.urg + (1 - w) * x.size));
    }
    acc.sort((a, b) => b.score - a.score || a.dueD - b.dueD);
    acc.forEach((x, i) => (x.rank = i + 1));

    const wk = WEEKS.map((W, i) => {
      const s = D(W.start);
      const bizDays = [0, 1, 2, 3, 4].map((k) => add(s, k)).filter(isBiz);
      return { ...W, i, s, bizDays, budget: Math.max(0, +p.weekly[i] || 0), used: 0, items: [] };
    });
    let monthUsed = 0;
    const take = (x, W, day, how) => {
      W.used += x.chf;
      monthUsed += x.chf;
      W.items.push(x);
      Object.assign(x, { week: W, day, how });
    };

    // 1. Payments you already scheduled keep their day and use their week's budget first.
    for (const x of acc) {
      const s = p.sched[x.id];
      if (!s) continue;
      const day = D(s);
      const W = wk.find((W) => W.bizDays.some((b) => iso(b) === s)) || wk[wk.length - 1];
      take(x, W, day, "scheduled");
    }
    // 2. The rest, highest priority first: the latest week that is on time and has room.
    for (const x of acc) {
      if (x.how) continue;
      x.trace = wk.map((W) => {
        const onTime = W.bizDays.filter((b) => b <= x.latest);
        const free = W.budget - W.used;
        const mfree = p.monthly - monthUsed;
        return { W, day: onTime[onTime.length - 1] || null, free, mfree, before: [...W.items] };
      });
      const pick = [...x.trace].reverse().find((t) => t.day && t.free >= x.chf - 0.005 && t.mfree >= x.chf - 0.005);
      if (pick) {
        take(x, pick.W, pick.day, "suggested");
        x.pick = pick;
      } else {
        const onTime = x.trace.filter((t) => t.day);
        const best = onTime.reduce((a, t) => (!a || Math.min(t.free, t.mfree) > Math.min(a.free, a.mfree) ? t : a), null);
        x.how = "short";
        x.best = best;
        x.short = best ? x.chf - Math.max(0, Math.min(best.free, best.mfree)) : x.chf;
      }
    }
    // Window: from the start of the chosen week (never before today) to the chosen day.
    for (const x of acc) {
      if (!x.week) continue;
      x.winFrom = x.week.bizDays[0];
    }
    return { acc, out, wk, monthUsed, maxChf };
  }

  /* ---------------- reasoning (the planner's own trace, in words) ---------------- */
  function reasoning(x, R) {
    const p = P();
    const w = p.wDue;
    const steps = [];
    steps.push(["Acceptable?", `Yes. ${esc(x.ok)}, so it can be planned. Invoices the checks stopped are left out.`]);
    steps.push([
      "Deadline",
      `Due ${fd(x.dueD)}, ${x.left} days from today. A transfer takes one business day, so the latest safe pay day is <b>${fd(x.latest)}</b>.`,
    ]);
    const higher = R.acc.filter((y) => y.rank < x.rank).map((y) => esc(y.v));
    steps.push([
      "Priority",
      `Urgency ${x.urg.toFixed(2)} (${x.left} days left of a 30-day horizon) × ${w}% + size ${x.size.toFixed(2)} (${money(x.chf)} of the largest, ${money(R.maxChf)}) × ${100 - w}% = <b>${x.score}</b>. ` +
        (x.rank === 1 ? "Rank 1 of " + R.acc.length + ": it picks its week first." : `Rank ${x.rank} of ${R.acc.length}: it picks after ${higher.length > 2 ? higher.slice(0, 2).join(", ") + " and " + (higher.length - 2) + " more" : higher.join(" and ")}.`),
    ]);
    if (x.how === "scheduled") {
      steps.push(["Budget", `You scheduled it for ${fd(x.day)}. It keeps that day and uses ${money(x.chf)} of the week of ${x.week.label} before anything else is planned.`]);
      steps.push(["Conclusion", `<b>Pay ${fd(x.day)}</b>, as scheduled. A reminder goes out ${p.lead} business day${p.lead > 1 ? "s" : ""} before, in time to cancel.`]);
      return steps;
    }
    const rows = x.trace
      .map((t) => {
        const taken = t.before.length ? ` after ${t.before.map((y) => esc(y.v.split(" ")[0])).join(", ")}` : "";
        let v, cls;
        if (!t.day) {
          v = "after the due date";
          cls = "late";
        } else if (t.free < x.chf - 0.005) {
          v = `${money(Math.max(0, t.free))} free${taken}: too little`;
          cls = "no";
        } else if (t.mfree < x.chf - 0.005) {
          v = `month has only ${money(Math.max(0, t.mfree))} left: too little`;
          cls = "no";
        } else if (x.pick && t.W === x.pick.W) {
          v = `${money(t.free)} free${taken}: fits`;
          cls = "yes";
        } else {
          v = `${money(t.free)} free${taken}: fits, but earlier than needed`;
          cls = "early";
        }
        return `<li class="pp-tr pp-tr-${cls}"><span>Week of ${t.W.label}</span><span>${v}</span></li>`;
      })
      .join("");
    steps.push(["Budget, week by week", `Checking each week up to ${fd(x.latest)} for ${money(x.chf)}${x.cur === "EUR" ? ` (${money(x.amt, "EUR")} at ${EUR_CHF})` : ""}:<ul class="pp-trace">${rows}</ul>`]);
    if (x.how === "short") {
      const b = x.best;
      steps.push([
        "Conclusion",
        `<b class="pp-red">No week before the due date has room.</b> ` +
          (b ? `The closest is the week of ${b.W.label}, short by ${money(x.short)}. Raise that week’s budget by at least that much, or the invoice will be paid late.` : "Raise a budget, or it will be paid late."),
      ]);
      return steps;
    }
    const firstFit = x.trace.find((t) => t.day && t.free >= x.chf - 0.005 && t.mfree >= x.chf - 0.005);
    const blockedEarlier = x.trace.filter((t) => t.day && t.W.i < x.week.i && t.free < x.chf - 0.005);
    let why;
    if (blockedEarlier.length && firstFit === x.pick)
      why = `The budget isn’t there before the week of ${x.week.label}, so paying now isn’t possible. Within that week, ${fd(x.day)} is ${+x.day === +x.latest ? "the last day that is still on time" : "the last business day"}, so the money stays in the account as long as possible.`;
    else why = `${fd(x.day)} is the latest day that is still on time and within budget, so ${money(x.chf)} stays in the account ${days(TODAY, x.day)} days longer. Paying earlier gains nothing: this invoice has no early-payment discount.`;
    if (x.latest > x.day && x.week.i < WEEKS.length - 1)
      why += ` Later weeks don’t have room for it once higher-priority invoices are placed.`;
    steps.push(["Why this day", why]);
    steps.push(["Conclusion", `<b>Pay ${fd(x.day)}</b> (${inWeeks(x.day)})${+x.winFrom === +x.day ? ", the only day that works" : `, window ${fd(x.winFrom)} to ${fd(x.day)}`}.`]);
    return steps;
  }

  /* ---------------- reminders ---------------- */
  function reminders(R) {
    const p = P();
    const list = [];
    for (const x of R.acc) {
      if (!x.day) {
        list.push({ when: TODAY, x, kind: "short", text: `<b>${esc(x.v)}</b> doesn’t fit the budget before it is due on ${fd(x.dueD)}.` });
        continue;
      }
      let when = prevBiz(x.day, p.lead);
      if (when < TODAY) when = TODAY;
      if (x.how === "scheduled")
        list.push({ when, x, kind: "cancel", text: `<b>${esc(x.v)}</b> is paid on ${fd(x.day)} (${money(x.chf)}). Cancel by ${fd(prevBiz(x.day))}, 17:00.` });
      else list.push({ when, x, kind: "pay", text: `<b>${esc(x.v)}</b> should be paid on ${fd(x.day)} and isn’t scheduled yet.` });
    }
    return list.sort((a, b) => a.when - b.when);
  }

  /* ---------------- view ---------------- */
  const ICON = {
    why: '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>',
    cal: '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    bell: '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
    ok: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>',
    chev: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  };

  /* ---------------- calendar ---------------- */
  const CAL_START = D("2026-11-30"); // Monday before 1 Dec
  const CAL_ROWS = 5;
  const PLAN_DAYS = WEEKS.flatMap((W) => [0, 1, 2, 3, 4].map((k) => add(D(W.start), k))).filter(isBiz);
  /** Business days this invoice can be paid on: inside the plan and on time. */
  const validDays = (x) => PLAN_DAYS.filter((d) => d <= x.latest);
  /** Budget left in the week of `d` once the scheduled payments (other than x) are counted. */
  function fitOn(x, d, R) {
    const W = R.wk.find((W) => W.bizDays.some((b) => +b === +d));
    if (!W) return { ok: false, free: 0, W: null };
    const used = R.acc.filter((y) => y.id !== x.id && y.how === "scheduled" && y.week === W).reduce((a, y) => a + y.chf, 0);
    const free = W.budget - used;
    return { ok: free >= x.chf - 0.005, free, W };
  }
  const short = (v) => v.replace(/ (AG|SA|GmbH|Sagl|Ltd)$/, "").replace(/ \(Schweiz\)/, "");

  function popCard(x, R, col) {
    const p = P();
    const days = validDays(x);
    const cur = p.draft && days.some((d) => iso(d) === p.draft) ? D(p.draft) : x.day;
    const f = fitOn(x, cur, R);
    const changed = x.how !== "scheduled" || iso(cur) !== iso(x.day);
    const opts = days
      .map((d) => {
        const ff = fitOn(x, d, R);
        const tag = ff.ok ? "fits the budget" : `over by ${money(x.chf - Math.max(0, ff.free))}`;
        return `<option value="${iso(d)}"${+d === +cur ? " selected" : ""}>${fd(d)} · ${tag}${+d === +x.latest ? " · last day" : ""}</option>`;
      })
      .join("");
    const reminder = prevBiz(cur, p.lead) < TODAY ? TODAY : prevBiz(cur, p.lead);
    return `<div class="pp-pop${col >= 4 ? " pp-pop-r" : ""}" role="dialog" aria-label="Payment to ${esc(x.v)}">
      <div class="pp-pop-h"><div><a class="pp-v" href="/invoices/${x.id}">${esc(x.v)}</a>
        <span class="pp-sub">${esc(x.no)} · due ${fd(x.dueD)}</span></div>
        <button type="button" class="pp-x" data-popclose="1" aria-label="Close">×</button></div>
      <div class="pp-pop-amt num">${money(x.amt, x.cur)}${x.cur === "EUR" ? ` <span class="pp-sub" style="display:inline">≈ ${money(x.chf)}</span>` : ""}</div>
      <div class="pp-pop-st ${x.how === "scheduled" ? "is-s" : ""}">${x.how === "scheduled" ? `${ICON.ok}Scheduled for ${fd(x.day)}` : `Suggested for ${fd(x.day)}, not scheduled yet`}</div>
      <label class="pp-pop-l" for="pp-day">Pay on</label>
      <select id="pp-day" data-draft="${x.id}">${opts}</select>
      <p class="pp-pop-fit ${f.ok ? "" : "pp-red"}">${
        f.ok
          ? `Week of ${f.W.label}: ${money(f.free)} free, ${money(f.free - x.chf)} left after this.`
          : `Week of ${f.W ? f.W.label : ""} has ${money(Math.max(0, f.free))} free: ${money(x.chf - Math.max(0, f.free))} over its budget.`
      } Reminder ${fd(reminder)}, 09:00.</p>
      <div class="pp-pop-a">
        ${changed ? `<button type="button" class="pp-btn pp-btn-p" data-save="${x.id}">${ICON.cal}${x.how === "scheduled" ? "Move to " + fd(cur) : "Schedule " + fd(cur)}</button>` : ""}
        ${x.how === "scheduled" ? `<button type="button" class="pp-btn pp-btn-d" data-unsched="${x.id}">Cancel payment</button>` : ""}
      </div>
    </div>`;
  }

  function calendar(R) {
    const p = P();
    const items = R.acc.filter((x) => x.day && (x.how === "scheduled" || p.ghosts));
    const nSched = R.acc.filter((x) => x.how === "scheduled").length;
    let cells = "";
    for (let r = 0; r < CAL_ROWS; r++) {
      for (let c = 0; c < 7; c++) {
        const d = add(CAL_START, r * 7 + c);
        const k = iso(d);
        const here = items.filter((x) => +x.day === +d);
        const dues = R.acc.filter((x) => +x.dueD === +d);
        const cls = ["pp-day"];
        if (d.getMonth() !== 11) cls.push("is-out");
        if (!isBiz(d)) cls.push("is-off");
        if (+d === +TODAY) cls.push("is-today");
        const chips = here
          .map(
            (x) => `<button type="button" class="pp-chip${x.how === "scheduled" ? " is-s" : ""}${p.pop === x.id ? " is-on" : ""}" data-chip="${x.id}" draggable="true" title="${esc(x.v)} · ${money(x.amt, x.cur)}">
              <span class="pp-chip-v">${esc(short(x.v))}</span><span class="pp-chip-a num">${money(x.amt, x.cur).replace(/^(CHF|EUR) /, "$1 ")}</span></button>`
          )
          .join("");
        const pop = here.find((x) => x.id === p.pop);
        cells += `<div class="${cls.join(" ")}" data-day="${k}">
          <div class="pp-day-h"><span class="pp-day-n">${d.getDate()}${d.getDate() === 1 ? " " + MO[d.getMonth()] : ""}</span>${
            +d === +TODAY ? '<span class="pp-tag">Today</span>' : HOLIDAYS.has(k) ? '<span class="pp-tag">Holiday</span>' : ""
          }</div>
          ${chips}
          ${dues.map((x) => `<span class="pp-due" title="${esc(x.v)} is due">Due · ${esc(short(x.v))}</span>`).join("")}
          ${pop ? popCard(pop, R, c) : ""}
        </div>`;
      }
      const W = R.wk.find((W) => +W.s === +add(CAL_START, r * 7));
      cells += W
        ? `<div class="pp-cal-w"><span class="pp-sub">Week budget</span><span class="num${W.used > W.budget + 0.005 ? " pp-red" : ""}">${money(W.used).replace("CHF ", "")}</span><span class="pp-sub num">of ${money(W.budget)}</span><span class="pp-bar"><i class="pp-seg pp-seg-s" style="width:${W.budget ? Math.min(100, (W.used / W.budget) * 100) : 0}%"></i></span></div>`
        : `<div class="pp-cal-w"><span class="pp-sub">Not planned</span></div>`;
    }
    return `<section aria-labelledby="pp-c" class="pp-card pp-cal">
      <div class="pp-head">
        <div><h2 id="pp-c" class="pp-h">${ICON.cal}Calendar <span class="mono text-[13px] text-muted">${nSched} scheduled</span></h2>
        <p class="pp-p">Click a payment to change its day or cancel it, or drag it to another day.</p></div>
        <div class="pp-cal-tools">
          <span class="pp-legend-i"><i class="pp-chip-k is-s"></i>Scheduled</span>
          <label class="pp-legend-i"><input type="checkbox" data-ghosts="1"${p.ghosts ? " checked" : ""}><i class="pp-chip-k"></i>Suggested</label>
          <span class="pp-legend-i"><i class="pp-due-k"></i>Due date</span>
        </div>
      </div>
      <div class="pp-cal-g" role="grid" aria-label="December 2026">
        ${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => `<div class="pp-cal-hd">${w}</div>`).join("")}<div class="pp-cal-hd">Week</div>
        ${cells}
      </div>
    </section>`;
  }

  function render() {
    const p = P();
    const R = plan();
    const sumWeekly = p.weekly.reduce((a, b) => a + (+b || 0), 0);
    const planned = R.acc.filter((x) => x.day);
    const unscheduled = planned.filter((x) => x.how === "suggested");
    const m = document.createElement("main");
    m.className = "mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 max-[720px]:px-4 pp";

    const weeks = R.wk
      .map((W) => {
        const segs = W.items
          .map((x) => `<i class="pp-seg${x.how === "scheduled" ? " pp-seg-s" : ""}" style="width:${W.budget ? Math.min(100, (x.chf / W.budget) * 100) : 0}%" title="${esc(x.v)} · ${money(x.chf)}"></i>`)
          .join("");
        const free = W.budget - W.used;
        return `<div class="pp-wk" data-week="${W.i}">
          <label class="pp-wk-l" for="pp-w${W.i}">Week of ${W.label}</label>
          <div class="pp-in"><span>CHF</span><input id="pp-w${W.i}" data-w="${W.i}" type="number" min="0" step="100" inputmode="numeric" value="${p.weekly[W.i]}"></div>
          <div class="pp-bar" role="img" aria-label="${money(W.used)} of ${money(W.budget)} planned">${segs}</div>
          <div class="pp-wk-f"><span>${W.items.length} payment${W.items.length === 1 ? "" : "s"}</span><span class="num${free < 0 ? " pp-red" : ""}">${money(Math.max(0, free))} free</span></div>
        </div>`;
      })
      .join("");

    const rows = R.acc
      .map((x) => {
        const open = !!p.open[x.id];
        let when, act;
        if (x.how === "short") {
          when = `<span class="pp-date pp-red">Doesn’t fit</span><span class="pp-sub">short ${money(x.short)} before ${fd(x.dueD)}</span>`;
          act = `<button type="button" class="pp-btn pp-btn-s" data-raise="${x.id}">Raise week ${x.best ? x.best.W.label : ""}</button>`;
        } else {
          const winTxt = +x.winFrom === +x.day ? `${x.day.getDate()} ${MO[x.day.getMonth()]} only` : `${x.winFrom.getDate()}–${x.day.getDate()} ${MO[x.day.getMonth()]}`;
          when = `<span class="pp-date">${fd(x.day)}</span><span class="pp-sub">${inWeeks(x.day)}</span><span class="pp-sub">window ${winTxt}</span>`;
          act =
            x.how === "scheduled"
              ? `<span class="pp-done">${ICON.ok}Scheduled</span><button type="button" class="pp-btn pp-btn-g" data-unsched="${x.id}">Cancel</button>`
              : `<button type="button" class="pp-btn pp-btn-p" data-sched="${x.id}">${ICON.cal}Schedule ${inWeeks(x.day)}</button>`;
        }
        return `<li class="pp-row${x.how === "scheduled" ? " is-sched" : ""}${open ? " is-open" : ""}" data-id="${x.id}">
          <div class="pp-grid">
            <span class="pp-rank mono">${x.rank}</span>
            <span class="min-w-0"><a class="pp-v" href="/invoices/${x.id}">${esc(x.v)}</a><span class="pp-sub">${esc(x.no)}</span></span>
            <span><span class="num">${fdd(x.dueD)}</span><span class="pp-sub">in ${x.left} days</span></span>
            <span class="text-right"><span class="num pp-amt">${money(x.amt, x.cur)}</span>${x.cur === "EUR" ? `<span class="pp-sub num">≈ ${money(x.chf)}</span>` : ""}</span>
            <span class="pp-score" title="Priority ${x.score} of 100"><span class="pp-meter"><i style="width:${x.score}%"></i></span><span class="num mono">${x.score}</span></span>
            <span>${when}</span>
            <span class="pp-act">${act}</span>
          </div>
          <div class="pp-why-row"><button type="button" class="pp-why-t" data-why="${x.id}" aria-expanded="${open}">${ICON.why}${open ? "Hide reasoning" : "Show reasoning"}${ICON.chev}</button></div>
          ${open ? `<ol class="pp-why" aria-label="Reasoning for ${esc(x.v)}">${reasoning(x, R).map(([h, b], i) => `<li><span class="pp-step mono">${i + 1}</span><div><b class="pp-step-h">${h}</b><div>${b}</div></div></li>`).join("")}</ol>` : ""}
        </li>`;
      })
      .join("");

    const rems = reminders(R)
      .map(
        (r) => `<li class="pp-rem pp-rem-${r.kind}"><span class="pp-rem-d">${+r.when === +TODAY ? "Today" : fd(r.when)}<small>${r.kind === "short" ? "now" : "09:00"}</small></span>
          <div><p>${r.text}</p>${
            r.kind === "cancel"
              ? `<button type="button" class="pp-link" data-unsched="${r.x.id}">Cancel payment</button>`
              : r.kind === "pay"
                ? `<button type="button" class="pp-link" data-sched="${r.x.id}">Schedule now</button>`
                : ""
          }</div></li>`
      )
      .join("");

    const out = R.out
      .map((x) => `<li><a class="pp-v" href="/invoices/${x.id}">${esc(x.v)}</a><span class="num">${money(x.amt, x.cur)}</span><span class="pp-sub">${esc(x.reason)}</span></li>`)
      .join("");

    const over = sumWeekly - p.monthly;
    m.innerHTML = `
      <div class="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div><h1 class="m-0 text-[28px] leading-9 font-medium text-ink">Pay plan</h1>
        <p class="m-0 mt-1 text-sm text-muted">When to pay each approved invoice, within the budget you set. Planned ${fd(TODAY)}.</p></div>
        <div class="pp-weights" aria-label="Priority weights">
          <span>Priority =</span>
          <b><span data-wd>${p.wDue}</span>% due date</b>
          <input type="range" min="40" max="90" step="5" value="${p.wDue}" aria-label="Weight of the due date" data-weight="1">
          <b><span data-wa>${100 - p.wDue}</span>% amount</b>
        </div>
      </div>

      <section aria-labelledby="pp-bud" class="pp-card pp-budget">
        <div class="pp-head">
          <div><h2 id="pp-bud" class="pp-h">Budget</h2><p class="pp-p">What you can pay out each week. The plan never spends more than this.</p></div>
          <div class="pp-month">
            <label for="pp-m">December</label>
            <div class="pp-in"><span>CHF</span><input id="pp-m" data-month="1" type="number" min="0" step="500" value="${p.monthly}"></div>
            <span class="pp-sub num${over > 0 ? " pp-red" : ""}">${over > 0 ? `Weeks add up to ${money(sumWeekly)}, ${money(over)} over the month` : `${money(R.monthUsed)} planned · ${money(Math.max(0, p.monthly - R.monthUsed))} left`}</span>
          </div>
        </div>
        <div class="pp-weeks">${weeks}</div>
        <div class="pp-legend"><span><i class="pp-seg pp-seg-s"></i>Scheduled</span><span><i class="pp-seg"></i>Suggested</span></div>
      </section>

      <div class="pp-cols">
        <section aria-labelledby="pp-q" class="pp-card pp-queue">
          <div class="pp-head">
            <div><h2 id="pp-q" class="pp-h">Priority queue <span class="mono text-[13px] text-muted">${R.acc.length}</span></h2>
            <p class="pp-p">Only invoices the checks cleared. Highest priority picks its week first, then each gets the latest pay day that is on time and in budget.</p></div>
            ${unscheduled.length ? `<button type="button" class="pp-btn pp-btn-s" data-schedall="1">${ICON.cal}Schedule all ${unscheduled.length}</button>` : ""}
          </div>
          <div class="pp-grid pp-th"><span>#</span><span>Vendor and invoice</span><span>Due</span><span class="text-right">Amount</span><span>Priority</span><span>Suggested pay day</span><span></span></div>
          <ol class="pp-list">${rows}</ol>
        </section>

        ${calendar(R)}

        <aside class="pp-side">
          <section aria-labelledby="pp-r" class="pp-card">
            <div class="pp-head"><div><h2 id="pp-r" class="pp-h">${ICON.bell}Reminders</h2>
              <p class="pp-p">By email and in the app, to you and Lea M. (AP lead).</p></div></div>
            <label class="pp-lead">Send
              <select data-lead="1">${[1, 2, 3].map((n) => `<option value="${n}"${n === p.lead ? " selected" : ""}>${n} business day${n > 1 ? "s" : ""}</option>`).join("")}</select>
              before each pay day</label>
            <ol class="pp-rems">${rems || '<li class="pp-p">Nothing planned.</li>'}</ol>
          </section>
          <section aria-labelledby="pp-o" class="pp-card">
            <div class="pp-head"><div><h2 id="pp-o" class="pp-h">Not in the plan <span class="mono text-[13px] text-muted">${R.out.length}</span></h2>
              <p class="pp-p">Never scheduled until a decision clears them.</p></div></div>
            <ul class="pp-out">${out}</ul>
          </section>
        </aside>
      </div>`;
    return m;
  }

  /* ---------------- interactions ---------------- */
  const rerender = (keepFocus) => {
    const y = window.scrollY;
    window.App.render();
    window.scrollTo(0, y);
    if (keepFocus) {
      const el = $(keepFocus);
      if (el) el.focus();
    }
  };
  function toast(msg) {
    const host = $("#toast");
    if (!host) return;
    host.innerHTML = `<div class="pp-toast" role="status">${msg}</div>`;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (host.innerHTML = ""), 2600);
  }
  function schedule(id) {
    const x = plan().acc.find((y) => y.id === id);
    if (!x || !x.day) return;
    P().sched[id] = iso(x.day);
    rerender();
    toast(`${esc(x.v)} scheduled for ${fd(x.day)}. Reminder ${fd(prevBiz(x.day, P().lead))}.`);
  }

  function moveTo(id, day) {
    const p = P();
    const before = plan();
    const x = before.acc.find((y) => y.id === id);
    if (!x) return;
    const ok = validDays(x).some((d) => iso(d) === day);
    if (!ok) return toast(`${esc(x.v)} can’t be paid on ${fd(D(day))}: it has to be a business day by ${fd(x.latest)}.`);
    const f = fitOn(x, D(day), before);
    const was = x.how === "scheduled" ? x.day : null;
    p.sched[id] = day;
    p.draft = null;
    rerender();
    toast(
      `${esc(x.v)} ${was ? (iso(was) === day ? "stays on" : "moved to") : "scheduled for"} ${fd(D(day))}.` +
        (f.ok ? ` Reminder ${fd(prevBiz(D(day), p.lead))}.` : ` <b style="color:#fca5a5">Over that week’s budget by ${money(x.chf - Math.max(0, f.free))}.</b>`)
    );
  }

  document.addEventListener("click", (e) => {
    if (!window.App || window.App.S.route !== "/pay-plan") return;
    const p = P();
    // A click outside the open payment card closes it.
    if (p.pop && !e.target.closest(".pp-pop, [data-chip]")) {
      p.pop = p.draft = null;
      rerender();
      if (!e.target.closest("main button")) return;
    }
    const b = e.target.closest("main button");
    if (!b) return;
    if (b.dataset.why) {
      p.open[b.dataset.why] = !p.open[b.dataset.why];
      return rerender();
    }
    if (b.dataset.sched) return schedule(b.dataset.sched);
    if (b.dataset.unsched) {
      delete p.sched[b.dataset.unsched];
      if (p.pop === b.dataset.unsched) p.draft = null;
      rerender();
      return toast("Payment cancelled. It’s back in the plan as a suggestion.");
    }
    if (b.dataset.chip) {
      p.pop = p.pop === b.dataset.chip ? null : b.dataset.chip;
      p.draft = null;
      return rerender();
    }
    if (b.dataset.popclose) {
      p.pop = p.draft = null;
      return rerender();
    }
    if (b.dataset.save) {
      const x = plan().acc.find((y) => y.id === b.dataset.save);
      const day = p.draft || (x && iso(x.day));
      if (!x || !day) return;
      return moveTo(x.id, day);
    }
    if (b.dataset.schedall) {
      const R = plan();
      R.acc.filter((x) => x.how === "suggested").forEach((x) => (p.sched[x.id] = iso(x.day)));
      rerender();
      return toast("All suggested payments scheduled.");
    }
    if (b.dataset.raise) {
      const x = plan().acc.find((y) => y.id === b.dataset.raise);
      if (x && x.best) {
        p.weekly[x.best.W.i] = Math.ceil((+p.weekly[x.best.W.i] + x.short) / 100) * 100;
        p.monthly = Math.max(p.monthly, p.weekly.reduce((a, c) => a + c, 0));
        rerender();
      }
    }
  });
  document.addEventListener("input", (e) => {
    if (!window.App || window.App.S.route !== "/pay-plan") return;
    const t = e.target;
    if (t.dataset.weight) {
      $("[data-wd]").textContent = t.value;
      $("[data-wa]").textContent = 100 - t.value;
    }
  });
  document.addEventListener("change", (e) => {
    if (!window.App || window.App.S.route !== "/pay-plan") return;
    const t = e.target;
    const p = P();
    if (t.dataset.weight) {
      p.wDue = +t.value;
      return rerender("[data-weight]");
    }
    if (t.dataset.w) {
      p.weekly[+t.dataset.w] = Math.max(0, Math.round(+t.value || 0));
      return rerender();
    }
    if (t.dataset.month) {
      p.monthly = Math.max(0, Math.round(+t.value || 0));
      return rerender();
    }
    if (t.dataset.draft) {
      p.draft = t.value;
      return rerender("#pp-day");
    }
    if (t.dataset.ghosts) {
      p.ghosts = t.checked;
      return rerender();
    }
    if (t.dataset.lead) {
      p.lead = +t.value;
      return rerender();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches && e.target.matches(".pp input[type=number]")) e.target.blur();
    if (e.key === "Escape" && window.App && window.App.S.route === "/pay-plan" && P().pop && !(window.Tour && window.Tour.active)) {
      P().pop = P().draft = null;
      rerender();
    }
  });

  /* drag a payment to another day */
  let dragId = null;
  document.addEventListener("dragstart", (e) => {
    const c = e.target.closest && e.target.closest(".pp [data-chip]");
    if (!c) return;
    dragId = c.dataset.chip;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dragId);
    const x = plan().acc.find((y) => y.id === dragId);
    const ok = new Set(x ? validDays(x).map(iso) : []);
    $$(".pp [data-day]").forEach((cell) => cell.classList.add(ok.has(cell.dataset.day) ? "can-drop" : "no-drop"));
    $(".pp-cal").classList.add("is-dragging");
  });
  document.addEventListener("dragend", () => {
    dragId = null;
    $$(".pp [data-day]").forEach((cell) => cell.classList.remove("can-drop", "no-drop", "is-over"));
    const cal = $(".pp-cal");
    if (cal) cal.classList.remove("is-dragging");
  });
  document.addEventListener("dragover", (e) => {
    const cell = dragId && e.target.closest && e.target.closest(".pp [data-day].can-drop");
    $$(".pp .is-over").forEach((c) => c !== cell && c.classList.remove("is-over"));
    if (!cell) return;
    e.preventDefault();
    cell.classList.add("is-over");
  });
  document.addEventListener("drop", (e) => {
    const cell = dragId && e.target.closest && e.target.closest(".pp [data-day].can-drop");
    if (!cell) return;
    e.preventDefault();
    const id = dragId;
    dragId = null;
    P().pop = null;
    moveTo(id, cell.dataset.day);
  });

  window.Plan = { render, plan, schedule, moveTo };
})();
