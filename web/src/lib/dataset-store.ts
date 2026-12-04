"use client";

import { useSyncExternalStore } from "react";
import type { ReasonKey, Rule } from "./confidence";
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
  /** The chance of paying a person set on an invoice's dial, 0..1. */
  conf: Record<string, number>;
  /** What each of those changes teaches, keyed by the invoice it was made on. Kept in the browser. */
  rules: Record<string, Rule>;
}

const KEY = "ap.dataSource";
const INITIAL: DatasetState = { source: "train", edits: {}, dec: {}, conf: {}, rules: {} };
const LEARN_KEY = "ap.confidenceLearning";

function saveLearning() {
  try {
    window.localStorage.setItem(LEARN_KEY, JSON.stringify({ conf: state.conf, rules: state.rules }));
  } catch {
    /* storage blocked: learning lasts for this visit */
  }
}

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
      const l = JSON.parse(window.localStorage.getItem(LEARN_KEY) || "null");
      if (l && typeof l === "object" && l.conf && l.rules) state = { ...state, conf: l.conf, rules: l.rules };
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
  /** A person sets an invoice's confidence; the rule says what it teaches. null gives it back to the model. */
  setConf(id: string, score: number | null, rule: Rule | null) {
    const conf = { ...state.conf };
    const rules = { ...state.rules };
    if (score == null || !rule) {
      delete conf[id];
      delete rules[id];
    } else {
      conf[id] = score;
      // Keep the reason the person already picked while they keep dragging.
      rules[id] = { ...rule, reason: state.rules[id]?.reason ?? rule.reason };
    }
    set({ conf, rules });
    saveLearning();
  },
  setReason(id: string, reason: ReasonKey) {
    const r = state.rules[id];
    if (!r) return;
    set({ rules: { ...state.rules, [id]: { ...r, reason } } });
    saveLearning();
  },
  decide(id: string, d: DocDecision | null) {
    const dec = { ...state.dec };
    if (d) dec[id] = d;
    else delete dec[id];
    set({ dec });
  },
};
