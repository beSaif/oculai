import { PLAN_HOLIDAYS, PLAN_INVOICES, PLAN_WEEKS, type PlanInvoice } from "@/data/pay-plan";
import { FX_EUR_CHF, TODAY as TODAY_ISO } from "@/lib/constants";
import { fmt } from "@/lib/format";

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
/** Fri 4 Dec */
export const fd = (d: Date) => `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]}`;
/** 04.12.2026 */
export const fdd = (d: Date) =>
  `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
export const money = (n: number, cur = "CHF") => `${cur} ${fmt(n)}`;
const rel = (d: Date) => {
  const n = daysBetween(TODAY, d);
  if (n <= 0) return "today";
  if (n === 1) return "tomorrow";
  if (n < 7) return `in ${n} days`;
  const w = n / 7;
  if (Number.isInteger(w)) return `in ${w} week${w > 1 ? "s" : ""}`;
  return `in ${n} days`;
};
export const inWeeks = (d: Date) => {
  const n = daysBetween(TODAY, d);
  if (n < 7) return rel(d);
  const w = Math.round(n / 7);
  return `in ${w} week${w > 1 ? "s" : ""}`;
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
  return {
    ok: false,
    why:
      inv.d === "review"
        ? "Needs review: " + inv.why.toLowerCase()
        : // Lower-case the first word, but not an acronym (IBAN, PDF).
          "Don’t pay: " + (/^[A-Z]{2}/.test(inv.why) ? inv.why : inv.why.charAt(0).toLowerCase() + inv.why.slice(1)),
  };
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

export function reasoning(x: Planned, R: Plan, p: PlanState): Step[] {
  const w = p.wDue;
  const steps: Step[] = [];
  const t = (h: string, ...parts: Array<string | { b: string; red?: boolean }>): Step => ({ h, kind: "text", parts });
  steps.push(t("Acceptable?", `Yes. ${x.ok}, so it can be planned. Invoices the checks stopped are left out.`));
  steps.push(
    t(
      "Deadline",
      `Due ${fd(x.dueD)}, ${x.left} days from today. A transfer takes one business day, so the latest safe pay day is `,
      { b: fd(x.latest) },
      ".",
    ),
  );
  const higher = R.acc.filter((y) => y.rank < x.rank).map((y) => y.v);
  steps.push(
    t(
      "Priority",
      `Urgency ${x.urg.toFixed(2)} (${x.left} days left of a 30-day horizon) × ${w}% + size ${x.size.toFixed(2)} (${money(x.chf)} of the largest, ${money(R.maxChf)}) × ${100 - w}% = `,
      { b: String(x.score) },
      ". " +
        (x.rank === 1
          ? "Rank 1 of " + R.acc.length + ": it picks its week first."
          : `Rank ${x.rank} of ${R.acc.length}: it picks after ${
              higher.length > 2 ? higher.slice(0, 2).join(", ") + " and " + (higher.length - 2) + " more" : higher.join(" and ")
            }.`),
    ),
  );
  if (x.how === "scheduled" && x.day && x.week) {
    steps.push(t("Budget", `You scheduled it for ${fd(x.day)}. It keeps that day and uses ${money(x.chf)} of the week of ${x.week.label} before anything else is planned.`));
    steps.push(
      t("Conclusion", { b: `Pay ${fd(x.day)}` }, `, as scheduled. A reminder goes out ${p.lead} business day${p.lead > 1 ? "s" : ""} before, in time to cancel.`),
    );
    return steps;
  }
  const trace = x.trace ?? [];
  const rows: TraceRow[] = trace.map((tr) => {
    const taken = tr.before.length ? ` after ${tr.before.map((y) => y.v.split(" ")[0]).join(", ")}` : "";
    const label = `Week of ${tr.W.label}`;
    if (!tr.day) return { label, text: "after the due date", cls: "late" };
    if (tr.free < x.chf - EPS) return { label, text: `${money(Math.max(0, tr.free))} free${taken}: too little`, cls: "no" };
    if (tr.mfree < x.chf - EPS) return { label, text: `month has only ${money(Math.max(0, tr.mfree))} left: too little`, cls: "no" };
    if (x.pick && tr.W === x.pick.W) return { label, text: `${money(tr.free)} free${taken}: fits`, cls: "yes" };
    return { label, text: `${money(tr.free)} free${taken}: fits, but earlier than needed`, cls: "early" };
  });
  steps.push({
    h: "Budget, week by week",
    kind: "trace",
    intro: `Checking each week up to ${fd(x.latest)} for ${money(x.chf)}${x.cur === "EUR" ? ` (${money(x.amt, "EUR")} at ${FX_EUR_CHF})` : ""}:`,
    rows,
  });
  if (x.how === "short") {
    const b = x.best;
    steps.push(
      t(
        "Conclusion",
        { b: "No week before the due date has room.", red: true },
        " " +
          (b
            ? `The closest is the week of ${b.W.label}, short by ${money(x.short ?? 0)}. Raise that week’s budget by at least that much, or the invoice will be paid late.`
            : "Raise a budget, or it will be paid late."),
      ),
    );
    return steps;
  }
  const day = x.day as Date;
  const week = x.week as Week;
  const firstFit = trace.find((tr) => tr.day && tr.free >= x.chf - EPS && tr.mfree >= x.chf - EPS);
  const blockedEarlier = trace.filter((tr) => tr.day && tr.W.i < week.i && tr.free < x.chf - EPS);
  let why: string;
  if (blockedEarlier.length && firstFit === x.pick)
    why = `The budget isn’t there before the week of ${week.label}, so paying now isn’t possible. Within that week, ${fd(day)} is ${
      +day === +x.latest ? "the last day that is still on time" : "the last business day"
    }, so the money stays in the account as long as possible.`;
  else
    why = `${fd(day)} is the latest day that is still on time and within budget, so ${money(x.chf)} stays in the account ${daysBetween(TODAY, day)} days longer. Paying earlier gains nothing: this invoice has no early-payment discount.`;
  if (x.latest > day && week.i < PLAN_WEEKS.length - 1) why += ` Later weeks don’t have room for it once higher-priority invoices are placed.`;
  steps.push(t("Why this day", why));
  const winFrom = x.winFrom as Date;
  steps.push(
    t(
      "Conclusion",
      { b: `Pay ${fd(day)}` },
      ` (${inWeeks(day)})${+winFrom === +day ? ", the only day that works" : `, window ${fd(winFrom)} to ${fd(day)}`}.`,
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
/** Monday before 1 Dec. */
export const CAL_START = D("2026-11-30");
export const CAL_ROWS = 5;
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
