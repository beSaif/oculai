"use client";

import { useMemo, useSyncExternalStore } from "react";
import { PLAN_DEFAULTS } from "@/data/pay-plan";
import { getLocale, translate, type Vars } from "@/lib/i18n";
import { D, fd, fitOn, iso, money, plan, prevBiz, validDays, type Plan, type PlanState } from "./model";

/**
 * Session state of the pay plan, shared by the Pay plan page and the Overview calendar,
 * so a payment scheduled on one shows on the other.
 */
const INITIAL: PlanState = { ...PLAN_DEFAULTS, weekly: [...PLAN_DEFAULTS.weekly], sched: {}, ghosts: true };

/** The last confirmation, shown as a toast. `warn` is the part shown in red. */
export type PlanToast = { id: number; text: string; warn?: string } | null;

let state = INITIAL;
let toast: PlanToast = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function set(patch: Partial<PlanState>) {
  state = { ...state, ...patch };
  emit();
}

/** Toasts are written once, in the language chosen when they appear. */
const tr = (en: string, vars?: Vars) => translate(getLocale(), en, vars);
const fl = (d: Date) => fd(d, getLocale());

function say(text: string, warn?: string) {
  toast = { id: (toast?.id ?? 0) + 1, text, warn };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast = null;
    emit();
  }, 2600);
  emit();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePlanState(): PlanState {
  return useSyncExternalStore(subscribe, () => state, () => INITIAL);
}

/** The state and the plan computed from it. */
export function usePlan(): { p: PlanState; R: Plan } {
  const p = usePlanState();
  const R = useMemo(() => plan(p), [p]);
  return { p, R };
}

export function usePlanToast(): PlanToast {
  return useSyncExternalStore(subscribe, () => toast, () => null);
}

export const planActions = {
  schedule(id: string) {
    const x = plan(state).acc.find((y) => y.id === id);
    if (!x || !x.day) return;
    set({ sched: { ...state.sched, [id]: iso(x.day) } });
    say(tr("{v} scheduled for {day}. Reminder {rem}.", { v: x.v, day: fl(x.day), rem: fl(prevBiz(x.day, state.lead)) }));
  },
  unschedule(id: string) {
    const sched = { ...state.sched };
    delete sched[id];
    set({ sched });
    say(tr("Payment cancelled. It’s back in the plan as a suggestion."));
  },
  /** Schedules or moves a payment to `day` (iso); refuses days that aren't on time. */
  moveTo(id: string, day: string) {
    const before = plan(state);
    const x = before.acc.find((y) => y.id === id);
    if (!x) return;
    if (!validDays(x).some((d) => iso(d) === day))
      return say(tr("{v} can’t be paid on {day}: it has to be a business day by {by}.", { v: x.v, day: fl(D(day)), by: fl(x.latest) }));
    const f = fitOn(x, D(day), before);
    const was = x.how === "scheduled" ? x.day : null;
    set({ sched: { ...state.sched, [id]: day } });
    const verb = was ? (iso(was) === day ? "stays on" : "moved to") : "scheduled for";
    const vars = { v: x.v, day: fl(D(day)), rem: fl(prevBiz(D(day), state.lead)) };
    if (f.ok) say(tr(`{v} ${verb} {day}. Reminder {rem}.`, vars));
    else say(tr(`{v} ${verb} {day}.`, vars), tr("Over that week’s budget by {n}.", { n: money(x.chf - Math.max(0, f.free)) }));
  },
  scheduleAll() {
    const sched = { ...state.sched };
    for (const x of plan(state).acc) if (x.how === "suggested" && x.day) sched[x.id] = iso(x.day);
    set({ sched });
    say(tr("All suggested payments scheduled."));
  },
  /** Raises the closest week's budget just enough for an invoice that doesn't fit. */
  raise(id: string) {
    const x = plan(state).acc.find((y) => y.id === id);
    if (!x || !x.best) return;
    const weekly = [...state.weekly];
    weekly[x.best.W.i] = Math.ceil((weekly[x.best.W.i] + (x.short ?? 0)) / 100) * 100;
    set({ weekly, monthly: Math.max(state.monthly, weekly.reduce((a, c) => a + c, 0)) });
  },
  setWeekly(i: number, v: number) {
    const weekly = [...state.weekly];
    weekly[i] = Math.max(0, Math.round(v || 0));
    set({ weekly });
  },
  setMonthly: (v: number) => set({ monthly: Math.max(0, Math.round(v || 0)) }),
  setWeight: (wDue: number) => set({ wDue }),
  setLead: (lead: number) => set({ lead }),
  setGhosts: (ghosts: boolean) => set({ ghosts }),
};
