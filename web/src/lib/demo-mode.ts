"use client";

import { useSyncExternalStore } from "react";

/**
 * Demo mode: a switch in Settings, remembered in this browser. While it is on, the app shows a
 * "Guided demo" button (and D starts it) that plays a narrated tour over the real screens.
 */
const KEY = "ap.demoMode";

let on = false;
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(l: () => void) {
  if (!loaded) {
    loaded = true;
    try {
      on = window.localStorage.getItem(KEY) === "1";
    } catch {
      /* storage blocked: off */
    }
  }
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useDemoMode(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => on,
    () => false,
  );
}

/** Asks the tour to start at a beat; the tour component listens for it. */
export const START_EVENT = "ap:demo-start";

export const demoMode = {
  set(v: boolean) {
    on = v;
    try {
      window.localStorage.setItem(KEY, v ? "1" : "0");
    } catch {
      /* storage blocked: lasts for this visit */
    }
    emit();
  },
  start(beat = 0) {
    if (!on) demoMode.set(true);
    window.dispatchEvent(new CustomEvent(START_EVENT, { detail: beat }));
  },
};
