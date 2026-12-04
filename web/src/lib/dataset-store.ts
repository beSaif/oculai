"use client";

import { useSyncExternalStore } from "react";
import type { DataSource, DocField, FlatEdits } from "./dataset";

/**
 * Session state for the real invoices: which data set the app shows (remembered in
 * the browser), the values a person corrected, and the decisions they took.
 */
export type DocDecision = "released" | "blocked";
export interface DatasetState {
  source: DataSource;
  edits: Record<string, FlatEdits>;
  dec: Record<string, DocDecision>;
}

const KEY = "ap.dataSource";
const INITIAL: DatasetState = { source: "train", edits: {}, dec: {} };

let state = INITIAL;
let loaded = false;
const listeners = new Set<() => void>();

function set(patch: Partial<DatasetState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  // Read the remembered choice once, on the client, after hydration.
  if (!loaded) {
    loaded = true;
    try {
      const s = window.localStorage.getItem(KEY);
      if ((s === "train" || s === "test" || s === "sample") && s !== state.source) state = { ...state, source: s };
    } catch {
      /* storage blocked: keep the default */
    }
  }
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useDataset(): DatasetState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => INITIAL,
  );
}

export const datasetActions = {
  setSource(source: DataSource) {
    try {
      window.localStorage.setItem(KEY, source);
    } catch {
      /* storage blocked: the choice lasts for this visit */
    }
    set({ source });
  },
  /** Stores a correction; a value equal to `base` removes it. */
  setField(id: string, k: DocField, v: string | null, base: string | null) {
    const cur = { ...(state.edits[id] || {}) };
    if (v === base) delete cur[k];
    else cur[k] = v;
    set({ edits: { ...state.edits, [id]: cur } });
  },
  decide(id: string, d: DocDecision | null) {
    const dec = { ...state.dec };
    if (d) dec[id] = d;
    else delete dec[id];
    set({ dec });
  },
};
