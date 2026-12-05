"use client";

import { useMemo, useSyncExternalStore } from "react";
import { CURRENT_USER } from "@/data/settings";
import { docsOf, rowOf, viewOf, type DataSource, type DocField, type DocRow, type FlatEdits } from "./dataset";

/**
 * Session state for the invoices: which data set the app shows (remembered in the
 * browser), the values a person corrected, the decisions they took, and a log of both.
 */
export type DocDecision = "released" | "blocked";

/** One thing a person did, for the audit log. */
export type LogEvent = { t: string; id: string; by: string } & (
  | { kind: "edit"; k: DocField; from: string | null; to: string | null }
  | { kind: "decide"; dec: DocDecision; against: boolean }
  | { kind: "reopen" }
);

export interface DatasetState {
  source: DataSource;
  edits: Record<string, FlatEdits>;
  dec: Record<string, DocDecision>;
  /** Newest last. */
  log: LogEvent[];
}

const KEY = "ap.dataSource";
const INITIAL: DatasetState = { source: "train", edits: {}, dec: {}, log: [] };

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
      if ((s === "train" || s === "test") && s !== state.source) state = { ...state, source: s };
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

/** For code outside React (the assistant's tools). */
export const getDataset = () => state;

const now = () => new Date().toISOString();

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
    const from = k in cur ? (cur[k] ?? null) : base;
    if (from === v) return;
    if (v === base) delete cur[k];
    else cur[k] = v;
    set({ edits: { ...state.edits, [id]: cur }, log: [...state.log, { t: now(), id, by: CURRENT_USER.name, kind: "edit", k, from, to: v }] });
  },
  /**
   * Releases or blocks an invoice; null reopens it. `recommended` is what the checks
   * said, so the log can tell a decision against them.
   */
  decide(id: string, d: DocDecision | null, recommended?: DocDecision) {
    const dec = { ...state.dec };
    if (d) dec[id] = d;
    else if (!dec[id]) return;
    else delete dec[id];
    const ev: LogEvent = d ? { t: now(), id, by: CURRENT_USER.name, kind: "decide", dec: d, against: !!recommended && recommended !== d } : { t: now(), id, by: CURRENT_USER.name, kind: "reopen" };
    set({ dec, log: [...state.log, ev] });
  },
};

export type RowStatus = DocRow["status"];

/** Where an invoice is: open until someone releases or blocks it. */
export function statusOf(S: DatasetState, id: string): RowStatus {
  const d = S.dec[id];
  return d === "released" ? "released" : d === "blocked" ? "blocked" : "open";
}

/** Every invoice of a state's data set as an inbox row, with corrections and decisions applied. */
export function rowsOf(S: DatasetState): DocRow[] {
  return docsOf(S.source).map((rec) => rowOf(viewOf(rec, S.source, S.edits[rec.id]), statusOf(S, rec.id)));
}

/** The rows of the data set shown now, recomputed when a correction or decision changes them. */
export function useRows(): DocRow[] {
  const S = useDataset();
  return useMemo(() => rowsOf(S), [S]);
}
