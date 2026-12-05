"use client";

import { useMemo, useSyncExternalStore } from "react";
import { CURRENT_USER, DEFAULT_SETTINGS, type SettingsValues } from "@/data/settings";
import { docsOf, registerUploads, rowOf, viewOf, type DataSource, type DocField, type DocRecord, type DocRow, type FlatEdits } from "./dataset";
import { DEFAULT_POLICY, type Policy } from "./rules";
import { getPolicy, getSettings, subscribeSettings, type RuleChange } from "./settings-store";

/**
 * Session state for the invoices: which data set the app shows (remembered in the
 * browser), the values a person corrected, the decisions they took, and a log of both.
 */
export type DocDecision = "released" | "blocked";

/** A change to the company's checks in Settings. `name` is the custom check's name; none for "saved". */
export type PolicyAction = RuleChange["action"] | "saved";

/**
 * One thing a person did, for the audit log. `id` is the invoice; for a "policy" event (a change
 * in Settings) it is "settings".
 */
export type LogEvent = { t: string; id: string; by: string } & (
  | { kind: "edit"; k: DocField; from: string | null; to: string | null }
  | { kind: "decide"; dec: DocDecision; against: boolean }
  | { kind: "reopen" }
  | { kind: "policy"; action: PolicyAction; name?: string; sections?: string[] }
  | { kind: "upload"; name: string; method: NonNullable<DocRecord["uploaded"]>["method"] }
);

export interface DatasetState {
  source: DataSource;
  /** Invoices uploaded on this machine (GET /api/invoices), newest first. They show in either data set. */
  uploads: DocRecord[];
  edits: Record<string, FlatEdits>;
  /**
   * The company policy from saved settings (built-in checks turned off, custom checks). Part of the
   * snapshot so the hydration render uses the defaults like the server, then the saved ones.
   */
  policy: Policy;
  dec: Record<string, DocDecision>;
  /** Newest last. */
  log: LogEvent[];
}

const KEY = "ap.dataSource";
const INITIAL: DatasetState = { source: "train", uploads: [], edits: {}, dec: {}, log: [], policy: DEFAULT_POLICY };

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
    // Saved settings change the checks, so every view of the invoices is recomputed.
    subscribeSettings(() => set({ policy: getPolicy() }));
    state = { ...state, policy: getPolicy() };
    try {
      const s = window.localStorage.getItem(KEY);
      if ((s === "train" || s === "test") && s !== state.source) state = { ...state, source: s };
    } catch {
      /* storage blocked: keep the default */
    }
    loadUploads();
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

/** The uploads stored on this machine, once per page load. Without the API (a static export) there are none. */
function loadUploads() {
  fetch("/api/invoices", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { uploads?: DocRecord[] } | null) => {
      if (j?.uploads?.length) set({ uploads: registerUploads(j.uploads) });
    })
    .catch(() => {
      /* offline or no API: no uploads */
    });
}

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
  /** Adds invoices uploaded just now (or opened before the list loaded); `logIt` writes the upload to the audit log. */
  addUploads(recs: DocRecord[], logIt = false) {
    if (!recs.length) return;
    const fresh = recs.filter((r) => !state.uploads.some((x) => x.id === r.id));
    const log = logIt
      ? [...state.log, ...fresh.map((r): LogEvent => ({ t: now(), id: r.id, by: CURRENT_USER.name, kind: "upload", name: r.uploaded?.name ?? r.id, method: r.uploaded?.method ?? "none" }))]
      : state.log;
    set({ uploads: registerUploads(recs), log });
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
  /** Logs a settings save: the sections saved, then each change to the custom checks. */
  logSettings(sections: string[], changes: RuleChange[]) {
    const t = now();
    const by = CURRENT_USER.name;
    const evs: LogEvent[] = [
      { t, id: "settings", by, kind: "policy", action: "saved", sections },
      ...changes.map((c): LogEvent => ({ t, id: "settings", by, kind: "policy", action: c.action, name: c.name })),
    ];
    set({ log: [...state.log, ...evs] });
  },
};

export type RowStatus = DocRow["status"];

/** Where an invoice is: open until someone releases or blocks it. */
export function statusOf(S: DatasetState, id: string): RowStatus {
  const d = S.dec[id];
  return d === "released" ? "released" : d === "blocked" ? "blocked" : "open";
}

/** Every invoice of a state's data set as an inbox row, uploads first, with corrections and decisions applied. */
export function rowsOf(S: DatasetState): DocRow[] {
  return [
    ...S.uploads.map((rec) => rowOf(viewOf(rec, "upload", S.edits[rec.id], S.policy), statusOf(S, rec.id))),
    ...docsOf(S.source).map((rec) => rowOf(viewOf(rec, S.source, S.edits[rec.id], S.policy), statusOf(S, rec.id))),
  ];
}

/** The rows of the data set shown now, recomputed when a correction or decision changes them. */
export function useRows(): DocRow[] {
  const S = useDataset();
  return useMemo(() => rowsOf(S), [S]);
}

/** The saved settings (`settings-store.ts`); re-renders when they are saved. The server render sees the defaults. */
export function useSettings(): SettingsValues {
  return useSyncExternalStore(subscribeSettings, getSettings, () => DEFAULT_SETTINGS);
}
