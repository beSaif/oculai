"use client";

import { useSyncExternalStore } from "react";

/**
 * Pay dates set by dragging a Pay invoice on the Overview calendar: invoice id → YYYY-MM-DD.
 * Kept for the session, like the pay plan's schedule.
 */
let dates: Readonly<Record<string, string>> = {};
const EMPTY: Readonly<Record<string, string>> = {};
const listeners = new Set<() => void>();

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePayDates(): Readonly<Record<string, string>> {
  return useSyncExternalStore(subscribe, () => dates, () => EMPTY);
}

/** Sets an invoice's pay date; `null` (or its own due date) puts it back on the due date. */
export function setPayDate(id: string, day: string | null) {
  const next = { ...dates };
  if (day) next[id] = day;
  else delete next[id];
  dates = next;
  listeners.forEach((l) => l());
}
