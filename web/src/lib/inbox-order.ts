"use client";

import { useSyncExternalStore } from "react";

/**
 * The invoice ids in the order the inbox last showed them (tab, search, sort and
 * vendor grouping applied). The invoice page reads it so Previous / Next walk the
 * same list the person was looking at. Kept for the browser session, so a reload
 * of an invoice page does not lose it.
 */
const KEY = "ap.inboxOrder";
const NONE: string[] = [];

let order = NONE;
let loaded = false;
const listeners = new Set<() => void>();

function subscribe(l: () => void) {
  // Read the remembered list once, on the client, after hydration.
  if (!loaded) {
    loaded = true;
    try {
      const s = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null");
      if (!order.length && Array.isArray(s) && s.every((x) => typeof x === "string")) order = s;
    } catch {
      /* storage blocked or unreadable: no remembered order */
    }
  }
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Called by the inbox whenever the rows it shows, or their order, change. */
export function setInboxOrder(ids: string[]) {
  loaded = true;
  order = ids;
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* storage blocked: the order lasts until the page is reloaded */
  }
  listeners.forEach((l) => l());
}

/** The inbox order when it contains `id`, otherwise `fallback`. */
export function useReviewOrder(id: string, fallback: string[]): string[] {
  const inbox = useSyncExternalStore(
    subscribe,
    () => order,
    () => NONE,
  );
  return inbox.includes(id) ? inbox : fallback;
}
