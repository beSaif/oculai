import { PLAN_HOLIDAYS, PLAN_INVOICES, PLAN_WEEKS, type PlanInvoice } from "@/data/pay-plan";
import { say } from "@/lib/dataset";
import { FX_EUR_CHF, TODAY as TODAY_ISO } from "@/lib/constants";
import { fmt } from "@/lib/format";
import { DATE_LOCALE, translate, type Locale, type T } from "@/lib/i18n";

/**
 * Pay plan: a budget-aware priority queue. Takes the invoices the checks cleared, scores
 * each one from its due date and amount, then gives it a pay day: the latest business day
 * that is still on time and still has budget. Highest priority picks its week first.
 */

/* ---------------- dates & money ---------------- */
export const D = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const add = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const daysBetween = (a: Date, b: Date) => Math.round((+b - +a) / 864e5);
export const isBiz = (d: Date) => d.getDay() > 0 && d.getDay() < 6 && !PLAN_HOLIDAYS.has(iso(d));
export const prevBiz = (d: Date, n = 1) => {
  let x = d;
  while (n > 0) {
    x = add(x, -1);
    if (isBiz(x)) n--;
  }
  return x;
};
export const TODAY = D(TODAY_ISO);
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** English `t`, the default for the helpers below. */
const EN: T = (en, vars) => translate("en", en, vars);
/** Fri 4 Dec (de: Fr., 4. Dez. · fr: ven. 4 déc.) */
export const fd = (d: Date, locale: Locale = "en") =>
  locale === "en"
    ? `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]}`
    : d.toLocaleDateString(DATE_LOCALE[locale], { weekday: "short", day: "numeric", month: "short" });
/** Dec (de: Dez. · fr: déc.) */
export const monthShort = (d: Date, locale: Locale = "en") =>
  locale === "en" ? MO[d.getMonth()] : d.toLocaleDateString(DATE_LOCALE[locale], { month: "short" });
/** 04.12.2026 */
export const fdd = (d: Date) =>
  `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
export const money = (n: number, cur = "CHF") => `${cur} ${fmt(n)}`;
/** "in 3 days", "in 1 week" … */
export const inDays = (n: number, t: T = EN) => (n === 1 ? t("in 1 day") : t("in {n} days", { n }));
const weeksText = (w: number, t: T) => (w === 1 ? t("in 1 week") : t("in {n} weeks", { n: w }));
const rel = (d: Date, t: T) => {
  const n = daysBetween(TODAY, d);
  if (n <= 0) return t("today");
  if (n === 1) return t("tomorrow");
  if (n < 7) return inDays(n, t);
  const w = n / 7;
  if (Number.isInteger(w)) return weeksText(w, t);
  return inDays(n, t);
};
export const inWeeks = (d: Date, t: T = EN) => {
  const n = daysBetween(TODAY, d);
  if (n < 7) return rel(d, t);
  return weeksText(Math.round(n / 7), t);
};
/** The week's dates, "7–11 Dec" (de: 7.–11. Dez. · fr: 7–11 déc.). */
export const weekLabel = (W: Week, locale: Locale = "en") => {
  if (locale === "en") return W.label;
  const last = W.bizDays[W.bizDays.length - 1] ?? add(W.s, 4);
  return new Intl.DateTimeFormat(DATE_LOCALE[locale], { day: "numeric", month: "short" }).formatRange(W.s, last);
};
/** Vendor name without its legal form, for the calendar chips. */
export const shortName = (v: string) => v.replace(/ (AG|SA|GmbH|Sagl|Ltd)$/, "").replace(/ \(Schweiz\)/, "");

/* ---------------- state ---------------- */
export interface PlanState {
  monthly: number;
  weekly: number[];
  wDue: number;
  lead: number;
  /** id -> iso pay day */
  sched: Record<string, string>;
  /** Calendar: show suggestions too. */
  ghosts: boolean;
}

/* ---------------- result types ---------------- */
export interface Week {
  start: string;
  label: string;
  i: number;
  s: Date;
  bizDays: Date[];
  budget: number;
  used: number;
  items: Planned[];
}
export interface Trace {
  W: Week;
  day: Date | null;
  free: number;
  mfree: number;
  before: Planned[];
}
export interface Planned extends PlanInvoice {
  ok: string;
  dueD: Date;
  chf: number;
  left: number;
  latest: Date;
  urg: number;
  size: number;
  score: number;
  rank: number;
  how?: "scheduled" | "suggested" | "short";
  week?: Week;
  day?: Date;
  trace?: Trace[];
  pick?: Trace;
  best?: Trace | null;
  short?: number;
  winFrom?: Date;
}
export interface Left extends PlanInvoice {
  /** Why the checks stopped it, in English, first word lower-cased: shown after "Don’t pay: ". */
  reason: string;
}
export interface Plan {
  acc: Planned[];
  out: Left[];
  wk: Week[];
  monthUsed: number;
  maxChf: number;
}

/* ---------------- which invoices are acceptable ---------------- */
function verdict(inv: PlanInvoice): { ok: boolean; why: string } {
  if (inv.d === "pay") return { ok: true, why: inv.why };
  // Lower-case the first word, but not an acronym (IBAN, UID).
  return { ok: false, why: /^[A-Z]{2}/.test(inv.why) ? inv.why : inv.why.charAt(0).toLowerCase() + inv.why.slice(1) };
}

const EPS = 0.005;

/* ---------------- the planner ---------------- */
export function plan(p: PlanState): Plan {
  const w = p.wDue / 100;
  const acc: Planned[] = [];
  const out: Left[] = [];
  for (const inv of PLAN_INVOICES) {
    const v = verdict(inv);
    if (!v.ok) {
      out.push({ ...inv, reason: v.why });
      continue;
    }
    const due = D(inv.due);
    const chf = inv.cur === "CHF" ? inv.amt : Math.round(inv.amt * FX_EUR_CHF * 100) / 100;
    acc.push({ ...inv, ok: v.why, dueD: due, chf, left: daysBetween(TODAY, due), latest: prevBiz(due), urg: 0, size: 0, score: 0, rank: 0 });
  }
  const maxChf = Math.max(...acc.map((x) => x.chf), 1);
  for (const x of acc) {
    x.urg = Math.min(1, Math.max(0, 1 - x.left / 30));
    x.size = x.chf / maxChf;
    x.score = Math.round(100 * (w * x.urg + (1 - w) * x.size));
  }
  acc.sort((a, b) => b.score - a.score || +a.dueD - +b.dueD);
  acc.forEach((x, i) => (x.rank = i + 1));

  const wk: Week[] = PLAN_WEEKS.map((W, i) => {
    const s = D(W.start);
    const bizDays = [0, 1, 2, 3, 4].map((k) => add(s, k)).filter(isBiz);
    return { ...W, i, s, bizDays, budget: Math.max(0, +p.weekly[i] || 0), used: 0, items: [] };
  });
  let monthUsed = 0;
  const take = (x: Planned, W: Week, day: Date, how: Planned["how"]) => {
    W.used += x.chf;
    monthUsed += x.chf;
    W.items.push(x);
    Object.assign(x, { week: W, day, how });
  };

  // 1. Payments you already scheduled keep their day and use their week's budget first.
  for (const x of acc) {
    const s = p.sched[x.id];
    if (!s) continue;
    const W = wk.find((W) => W.bizDays.some((b) => iso(b) === s)) || wk[wk.length - 1];
    take(x, W, D(s), "scheduled");
  }
  // 2. The rest, highest priority first: the latest week that is on time and has room.
  for (const x of acc) {
    if (x.how) continue;
    const trace: Trace[] = wk.map((W) => {
      const onTime = W.bizDays.filter((b) => b <= x.latest);
      return { W, day: onTime[onTime.length - 1] || null, free: W.budget - W.used, mfree: p.monthly - monthUsed, before: [...W.items] };
    });
    x.trace = trace;
    const pick = [...trace].reverse().find((t) => t.day && t.free >= x.chf - EPS && t.mfree >= x.chf - EPS);
    if (pick && pick.day) {
      take(x, pick.W, pick.day, "suggested");
      x.pick = pick;
    } else {
      const best = trace
        .filter((t) => t.day)
        .reduce<Trace | null>((a, t) => (!a || Math.min(t.free, t.mfree) > Math.min(a.free, a.mfree) ? t : a), null);
      x.how = "short";
      x.best = best;
      x.short = best ? x.chf - Math.max(0, Math.min(best.free, best.mfree)) : x.chf;
    }
  }
  // Window: from the start of the chosen week to the chosen day.
  for (const x of acc) if (x.week) x.winFrom = x.week.bizDays[0];
  return { acc, out, wk, monthUsed, maxChf };
}

/* ---------------- reasoning (the planner's own trace, in words) ---------------- */
export type TraceRow = { label: string; text: string; cls: "late" | "no" | "yes" | "early" };
export type Step =
  | { h: string; kind: "text"; parts: ReadonlyArray<string | { b: string; red?: boolean }> }
  | { h: string; kind: "trace"; intro: string; rows: TraceRow[] };

/** Splits a translated template at `{b}` into text and one bold part. */
function rich(s: string, b: string, red?: boolean): Array<string | { b: string; red?: boolean }> {
  const [a, z = ""] = s.split("{b}");
  return [a, { b, red }, z].filter((p) => p !== "");
}

export function reasoning(x: Planned, R: Plan, p: PlanState, t: T = EN, locale: Locale = "en"): Step[] {
  const w = p.wDue;
  const steps: Step[] = [];
  const f = (d: Date) => fd(d, locale);
  const wl = (W: Week) => weekLabel(W, locale);
  const step = (h: string, parts: Array<string | { b: string; red?: boolean }>): Step => ({ h, kind: "text", parts });
  steps.push(step(t("Acceptable?"), [t("Yes. {reason}, so it can be planned. Invoices the checks stopped are left out.", { reason: say(x.whyMsg, t) })]));
  steps.push(
    step(
      t("Deadline"),
      rich(
        t("Due {due}, {n} days from today. A transfer takes one business day, so the latest safe pay day is {b}.", { due: f(x.dueD), n: x.left }),
        f(x.latest),
      ),
    ),
  );
  const higher = R.acc.filter((y) => y.rank < x.rank).map((y) => y.v);
  const names =
    higher.length > 2
      ? t("{first} and {n} more", { first: higher.slice(0, 2).join(", "), n: higher.length - 2 })
      : higher.length === 2
        ? t("{x} and {y}", { x: higher[0], y: higher[1] })
        : higher.join("");
  const rankText =
    x.rank === 1
      ? t("Rank 1 of {total}: it picks its week first.", { total: R.acc.length })
      : t("Rank {rank} of {total}: it picks after {names}.", { rank: x.rank, total: R.acc.length, names });
  steps.push(
    step(
      t("Priority"),
      rich(
        t("Urgency {urg} ({n} days left of a 30-day horizon) × {w}% + size {size} ({chf} of the largest, {max}) × {rest}% = {b}.", {
          urg: x.urg.toFixed(2),
          n: x.left,
          w,
          size: x.size.toFixed(2),
          chf: money(x.chf),
          max: money(R.maxChf),
          rest: 100 - w,
        }) +
          " " +
          rankText,
        String(x.score),
      ),
    ),
  );
  if (x.how === "scheduled" && x.day && x.week) {
    steps.push(
      step(t("Budget"), [
        t("You scheduled it for {day}. It keeps that day and uses {chf} of the week of {week} before anything else is planned.", {
          day: f(x.day),
          chf: money(x.chf),
          week: wl(x.week),
        }),
      ]),
    );
    steps.push(
      step(
        t("Conclusion"),
        rich(
          p.lead === 1
            ? t("{b}, as scheduled. A reminder goes out 1 business day before, in time to cancel.")
            : t("{b}, as scheduled. A reminder goes out {n} business days before, in time to cancel.", { n: p.lead }),
          t("Pay {day}", { day: f(x.day) }),
        ),
      ),
    );
    return steps;
  }
  const trace = x.trace ?? [];
  const rows: TraceRow[] = trace.map((tr) => {
    const after = tr.before.map((y) => y.v.split(" ")[0]).join(", ");
    const label = t("Week of {week}", { week: wl(tr.W) });
    if (!tr.day) return { label, text: t("after the due date"), cls: "late" };
    const free = money(Math.max(0, tr.free));
    if (tr.free < x.chf - EPS)
      return { label, text: after ? t("{free} free after {names}: too little", { free, names: after }) : t("{free} free: too little", { free }), cls: "no" };
    if (tr.mfree < x.chf - EPS) return { label, text: t("month has only {left} left: too little", { left: money(Math.max(0, tr.mfree)) }), cls: "no" };
    if (x.pick && tr.W === x.pick.W)
      return { label, text: after ? t("{free} free after {names}: fits", { free, names: after }) : t("{free} free: fits", { free }), cls: "yes" };
    return {
      label,
      text: after
        ? t("{free} free after {names}: fits, but earlier than needed", { free, names: after })
        : t("{free} free: fits, but earlier than needed", { free }),
      cls: "early",
    };
  });
  steps.push({
    h: t("Budget, week by week"),
    kind: "trace",
    intro:
      x.cur === "EUR"
        ? t("Checking each week up to {day} for {chf} ({eur} at {rate}):", { day: f(x.latest), chf: money(x.chf), eur: money(x.amt, "EUR"), rate: FX_EUR_CHF })
        : t("Checking each week up to {day} for {chf}:", { day: f(x.latest), chf: money(x.chf) }),
    rows,
  });
  if (x.how === "short") {
    const b = x.best;
    steps.push(
      step(t("Conclusion"), [
        { b: t("No week before the due date has room."), red: true },
        " " +
          (b
            ? t("The closest is the week of {week}, short by {short}. Raise that week’s budget by at least that much, or the invoice will be paid late.", {
                week: wl(b.W),
                short: money(x.short ?? 0),
              })
            : t("Raise a budget, or it will be paid late.")),
      ]),
    );
    return steps;
  }
  const day = x.day as Date;
  const week = x.week as Week;
  const firstFit = trace.find((tr) => tr.day && tr.free >= x.chf - EPS && tr.mfree >= x.chf - EPS);
  const blockedEarlier = trace.filter((tr) => tr.day && tr.W.i < week.i && tr.free < x.chf - EPS);
  let why: string;
  if (blockedEarlier.length && firstFit === x.pick)
    why =
      +day === +x.latest
        ? t(
            "The budget isn’t there before the week of {week}, so paying now isn’t possible. Within that week, {day} is the last day that is still on time, so the money stays in the account as long as possible.",
            { week: wl(week), day: f(day) },
          )
        : t(
            "The budget isn’t there before the week of {week}, so paying now isn’t possible. Within that week, {day} is the last business day, so the money stays in the account as long as possible.",
            { week: wl(week), day: f(day) },
          );
  else
    why = t(
      "{day} is the latest day that is still on time and within budget, so {chf} stays in the account {n} days longer. Paying earlier gains nothing: this invoice has no early-payment discount.",
      { day: f(day), chf: money(x.chf), n: daysBetween(TODAY, day) },
    );
  if (x.latest > day && week.i < PLAN_WEEKS.length - 1) why += " " + t("Later weeks don’t have room for it once higher-priority invoices are placed.");
  steps.push(step(t("Why this day"), [why]));
  const winFrom = x.winFrom as Date;
  steps.push(
    step(
      t("Conclusion"),
      rich(
        +winFrom === +day
          ? t("{b} ({when}), the only day that works.", { when: inWeeks(day, t) })
          : t("{b} ({when}), window {from} to {to}.", { when: inWeeks(day, t), from: f(winFrom), to: f(day) }),
        t("Pay {day}", { day: f(day) }),
      ),
    ),
  );
  return steps;
}

/* ---------------- reminders ---------------- */
export interface Reminder {
  when: Date;
  x: Planned;
  kind: "short" | "cancel" | "pay";
}

export function reminders(R: Plan, p: PlanState): Reminder[] {
  const list: Reminder[] = [];
  for (const x of R.acc) {
    if (!x.day) {
      list.push({ when: TODAY, x, kind: "short" });
      continue;
    }
    let when = prevBiz(x.day, p.lead);
    if (when < TODAY) when = TODAY;
    list.push({ when, x, kind: x.how === "scheduled" ? "cancel" : "pay" });
  }
  return list.sort((a, b) => +a.when - +b.when);
}

/* ---------------- calendar ---------------- */
const PLAN_DAYS = PLAN_WEEKS.flatMap((W) => [0, 1, 2, 3, 4].map((k) => add(D(W.start), k))).filter(isBiz);
/** Business days this invoice can be paid on: inside the plan and on time. */
export const validDays = (x: Planned) => PLAN_DAYS.filter((d) => d <= x.latest);
/** Budget left in the week of `d` once the scheduled payments (other than x) are counted. */
export function fitOn(x: Planned, d: Date, R: Plan): { ok: boolean; free: number; W: Week | null } {
  const W = R.wk.find((W) => W.bizDays.some((b) => +b === +d));
  if (!W) return { ok: false, free: 0, W: null };
  const used = R.acc.filter((y) => y.id !== x.id && y.how === "scheduled" && y.week === W).reduce((a, y) => a + y.chf, 0);
  const free = W.budget - used;
  return { ok: free >= x.chf - EPS, free, W };
}
