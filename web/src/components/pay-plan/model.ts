import { PLAN_HOLIDAYS, PLAN_INVOICES, PLAN_WEEK, type PlanInvoice } from "@/data/pay-plan";
import { FX_EUR_CHF, TODAY as TODAY_ISO } from "@/lib/constants";
import { fmt } from "@/lib/format";
import { DATE_LOCALE, translate, type Locale, type T } from "@/lib/i18n";

/**
 * Pay plan: pay only what's due, keep the cash. Takes the invoices the checks cleared and
 * pays each one on the last business day that is still on time. Two groups:
 * - Pay this week: due before the next payment run is over.
 * - Can wait: everything else; that money stays in the account.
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
/** Vendor name without its legal form, for the calendar chips. */
export const shortName = (v: string) => v.replace(/ (AG|SA|GmbH|Sagl|Ltd)$/, "").replace(/ \(Schweiz\)/, "");

/* ---------------- state ---------------- */
export interface PlanState {
  /** Reminder, business days before the pay day. */
  lead: number;
  /** id -> iso pay day */
  sched: Record<string, string>;
}

/* ---------------- result types ---------------- */
export type Group = "now" | "wait";
export interface Planned extends PlanInvoice {
  dueD: Date;
  /** Amount in CHF (EUR converted). */
  chf: number;
  /** Last business day the transfer can leave and still arrive on time. */
  latest: Date;
  group: Group;
  /** Pay day: the scheduled one, else the suggested one. */
  day: Date;
  how: "scheduled" | "suggested";
}
export interface Left extends PlanInvoice {
  /** Why the checks stopped it, in English, first word lower-cased: shown after "Don’t pay: ". */
  reason: string;
}
export interface Plan {
  acc: Planned[];
  out: Left[];
  now: Planned[];
  wait: Planned[];
  /** The next payment run, Monday to Friday. */
  week: { from: Date; to: Date };
}

/* ---------------- which invoices are acceptable ---------------- */
function verdict(inv: PlanInvoice): { ok: boolean; why: string } {
  if (inv.d === "pay") return { ok: true, why: inv.why };
  // Lower-case the first word, but not an acronym (IBAN, UID).
  return { ok: false, why: /^[A-Z]{2}/.test(inv.why) ? inv.why : inv.why.charAt(0).toLowerCase() + inv.why.slice(1) };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
export const sum = (xs: Planned[]) => round2(xs.reduce((a, x) => a + x.chf, 0));

/* ---------------- the planner ---------------- */
export function plan(p: PlanState): Plan {
  const week = { from: D(PLAN_WEEK.start), to: D(PLAN_WEEK.end) };
  const acc: Planned[] = [];
  const out: Left[] = [];
  for (const inv of PLAN_INVOICES) {
    const v = verdict(inv);
    if (!v.ok) {
      out.push({ ...inv, reason: v.why });
      continue;
    }
    const dueD = D(inv.due);
    const chf = inv.cur === "CHF" ? inv.amt : round2(inv.amt * FX_EUR_CHF);
    const latest = prevBiz(dueD);
    const group: Group = latest <= week.to ? "now" : "wait";
    // Never before the payment run starts.
    const day = latest < week.from ? week.from : latest;
    const s = p.sched[inv.id];
    acc.push({ ...inv, dueD, chf, latest, group, day: s ? D(s) : day, how: s ? "scheduled" : "suggested" });
  }
  acc.sort((a, b) => +a.day - +b.day || b.chf - a.chf);
  const of = (g: Group) => acc.filter((x) => x.group === g);
  return { acc, out, now: of("now"), wait: of("wait"), week };
}

/* ---------------- reminders ---------------- */
export interface Reminder {
  when: Date;
  x: Planned;
  kind: "cancel" | "pay";
}

/** One reminder per payment this week: the ones that need a decision soon. */
export function reminders(R: Plan, p: PlanState): Reminder[] {
  const list: Reminder[] = [];
  for (const x of R.now) {
    let when = prevBiz(x.day, p.lead);
    if (when < TODAY) when = TODAY;
    list.push({ when, x, kind: x.how === "scheduled" ? "cancel" : "pay" });
  }
  return list.sort((a, b) => +a.when - +b.when);
}
