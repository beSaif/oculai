"use client";

import { useMemo, useSyncExternalStore } from "react";
import { PLAN_DEFAULTS } from "@/data/pay-plan";
import { getLocale, translate, type Vars } from "@/lib/i18n";
import { fd, iso, plan, prevBiz, type Plan, type PlanState } from "./model";

/**
 * Session state of the pay plan: the reminder lead time and the payments you scheduled.
 */
const INITIAL: PlanState = { ...PLAN_DEFAULTS, sched: {} };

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
    if (!x) return;
    set({ sched: { ...state.sched, [id]: iso(x.day) } });
    say(tr("{v} scheduled for {day}. Reminder {rem}.", { v: x.v, day: fl(x.day), rem: fl(prevBiz(x.day, state.lead)) }));
  },
  unschedule(id: string) {
    const sched = { ...state.sched };
    delete sched[id];
    set({ sched });
    say(tr("Payment cancelled. It’s back in the plan as a suggestion."));
  },
  /** Schedules every payment due this week. */
  scheduleWeek() {
    const sched = { ...state.sched };
    for (const x of plan(state).now) if (x.how === "suggested") sched[x.id] = iso(x.day);
    set({ sched });
    say(tr("All payments due this week scheduled."));
  },
  setLead: (lead: number) => set({ lead }),
  /** Nothing scheduled (the demo starts from here). */
  reset: () => set({ sched: {} }),
};
