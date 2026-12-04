"use client";

import { useSyncExternalStore } from "react";
import { PAST_DECISIONS } from "@/data/invoice-detail";
import { chf, dmy, fmt } from "@/lib/format";
import type { Invoice } from "@/lib/types";
import { answer, classify, clockText, detailOf, r2, validateField, type AskKind, type Confirmed, type Edits, type Field, type FieldKey } from "./logic";

/**
 * Session state of the invoice detail screen (the design's component state). It lives
 * in a module store so that decisions, activity and chats survive moving between
 * invoices with Previous / Next.
 */

export type DecAction = "released" | "blocked" | "lead";
export interface Dec {
  action: DecAction;
  by: string;
  t: string;
  day: string;
  override: boolean;
  reason: string;
  /** Decided before this session. */
  hist?: boolean;
  /** Just decided: the stamp animates in. */
  fresh?: boolean;
}
export interface LogEntry {
  t: string;
  what: string;
  sub: string;
}
export interface ChatMsg {
  q: string;
  k: AskKind;
  a: string | null;
  src?: string;
  mail?: string;
  mailLang?: string;
}
export interface OverrideState {
  id: string;
  action: "released" | "blocked";
  reason: string;
  err: string;
}
export type SideTab = "record" | "file";
export type DocMode = "original" | "parsed";
/** The field being corrected, and where its editor is open. */
export interface FieldEdit {
  k: FieldKey;
  v: string;
  err: string;
  at: "doc" | "panel";
}
export type View = "normal" | "loading" | "error";

export interface DetailState {
  zoom: 100 | 125 | 150;
  tab: "fields" | "json";
  hl: string | null;
  dec: Record<string, Dec>;
  log: Record<string, LogEntry[]>;
  called: Record<string, string>;
  chat: Record<string, ChatMsg[]>;
  ask: string;
  thinking: string | null;
  ov: OverrideState | null;
  undo: { id: string; left: number } | null;
  clock: number;
  editing: string | null;
  edit: { total: string; due: string };
  editErr: string;
  confirmed: Record<string, Confirmed>;
  /** View forced by Retry, valid while the ?view= it was set under is unchanged. */
  viewOv: { base: View; v: View } | null;
  copied: string | null;
  wrong: Record<string, boolean>;
  tabSel: Record<string, SideTab>;
  docMode: DocMode;
  fieldEdit: FieldEdit | null;
  edits: Record<string, Edits>;
}

const INITIAL: DetailState = {
  zoom: 100,
  tab: "fields",
  hl: null,
  dec: Object.fromEntries(
    Object.entries(PAST_DECISIONS).map(([id, p]) => [
      id,
      { action: p.action, by: p.by, t: p.t, day: p.day, override: !!p.override, reason: p.reason ?? "", hist: true },
    ]),
  ),
  log: {},
  called: {},
  chat: {},
  ask: "",
  thinking: null,
  ov: null,
  undo: null,
  clock: 42,
  editing: null,
  edit: { total: "", due: "" },
  editErr: "",
  confirmed: {},
  viewOv: null,
  copied: null,
  wrong: {},
  tabSel: {},
  docMode: "original",
  fieldEdit: null,
  edits: {},
};

let state = INITIAL;
const listeners = new Set<() => void>();

function set(patch: Partial<DetailState> | ((s: DetailState) => Partial<DetailState>)) {
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The current state, for code outside React (the assistant's tools). */
export function getDetailState(): DetailState {
  return state;
}

export function useDetailState(): DetailState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => INITIAL,
  );
}

/* ---------- timers ---------- */

let iv: ReturnType<typeof setInterval> | undefined;
let tAsk: ReturnType<typeof setTimeout> | undefined;
let tCopy: ReturnType<typeof setTimeout> | undefined;
let tRetry: ReturnType<typeof setTimeout> | undefined;

function ensureTimer() {
  clearInterval(iv);
  iv = setInterval(() => {
    const u = state.undo;
    if (!u) {
      clearInterval(iv);
      return;
    }
    if (u.left <= 1) {
      clearInterval(iv);
      set({ undo: null });
    } else set({ undo: { id: u.id, left: u.left - 1 } });
  }, 1000);
}

function addLog(id: string, what: string, sub: string) {
  const log = { ...state.log };
  log[id] = (log[id] || []).concat([{ t: clockText(state.clock), what, sub }]);
  return log;
}

/* ---------- actions ---------- */

export const actions = {
  /** Called when another invoice is opened. */
  select() {
    set({ hl: null, editing: null, editErr: "", ask: "", ov: null, fieldEdit: null });
  },

  setZoom(zoom: DetailState["zoom"]) {
    set({ zoom });
  },
  setTab(tab: DetailState["tab"]) {
    set({ tab });
  },
  toggleHl(k: string) {
    set((s) => ({ hl: s.hl === k ? null : k }));
  },
  setHl(hl: string | null) {
    set({ hl });
  },
  setDocMode(docMode: DocMode) {
    set({ docMode, fieldEdit: null });
  },

  /* correct one extracted field, from the document or the fields panel */
  openFieldEdit(f: Field, at: FieldEdit["at"]) {
    set({ fieldEdit: { k: f.k, v: f.v, err: "", at }, hl: f.k });
  },
  setFieldEdit(v: string) {
    set((s) => (s.fieldEdit ? { fieldEdit: { ...s.fieldEdit, v, err: "" } } : {}));
  },
  cancelFieldEdit() {
    set({ fieldEdit: null });
  },
  saveFieldEdit(inv: Invoice, f: Field) {
    const fe = state.fieldEdit;
    if (!fe) return;
    const res = validateField(fe.k, fe.v);
    if ("err" in res) {
      set({ fieldEdit: { ...fe, err: res.err } });
      return;
    }
    const first = f.orig ?? f.v;
    if (res.v === f.v) {
      set({ fieldEdit: null });
      return;
    }
    const cur = { ...(state.edits[inv.id] || {}) };
    // Typing the first reading back removes the correction.
    if (res.v === first) delete cur[fe.k];
    else cur[fe.k] = res.v;
    const log = addLog(inv.id, `${f.label} corrected by Saif K.`, `${f.v} → ${res.v} · checks re-run`);
    set({ edits: { ...state.edits, [inv.id]: cur }, log, fieldEdit: null, clock: state.clock + 1 });
  },
  /** Correct a field to an already validated value, without the editor (the assistant, after the user approved). */
  applyFieldEdit(inv: Invoice, f: Field, v: string, via = "") {
    if (v === f.v) return;
    const first = f.orig ?? f.v;
    const cur = { ...(state.edits[inv.id] || {}) };
    if (v === first) delete cur[f.k];
    else cur[f.k] = v;
    const log = addLog(inv.id, `${f.label} corrected by Saif K.`, `${f.v} → ${v} · checks re-run` + (via ? ` · via ${via}` : ""));
    set({ edits: { ...state.edits, [inv.id]: cur }, log, fieldEdit: null, hl: f.k, clock: state.clock + 1 });
  },
  /** Confirm the low-confidence total and due date exactly as they were read. */
  confirmAsRead(inv: Invoice, via = "") {
    const t = clockText(state.clock);
    const confirmed = { ...state.confirmed, [inv.id]: { total: inv.total, due: dmy(inv.due), dueIso: inv.due, t } };
    const log = addLog(inv.id, "Fields confirmed by Saif K.", "Total and due date confirmed as read" + (via ? ` · via ${via}` : ""));
    set({ confirmed, log, editing: null, editErr: "", clock: state.clock + 1 });
  },
  revertField(inv: Invoice, f: Field) {
    if (f.orig == null) return;
    const cur = { ...(state.edits[inv.id] || {}) };
    delete cur[f.k];
    const log = addLog(inv.id, `${f.label} correction removed by Saif K.`, `Back to ${f.orig} · checks re-run`);
    set({ edits: { ...state.edits, [inv.id]: cur }, log, fieldEdit: null, clock: state.clock + 1 });
  },

  setSideTab(id: string, tab: SideTab) {
    set((s) => ({ tabSel: { ...s.tabSel, [id]: tab } }));
  },

  /** `via` names the channel when it was not a button on the invoice page ("assistant"). */
  decide(inv: Invoice, action: "released" | "blocked", override: boolean, reason = "", via = "") {
    const lead = override && chf(inv) > 10000;
    const t = clockText(state.clock);
    const dec = { ...state.dec };
    dec[inv.id] = { action: lead ? "lead" : action, by: "Saif K.", t, day: "4 Dec", override, reason, fresh: true };
    const what = lead
      ? "Sent to AP lead for approval by Saif K."
      : (action === "released" ? "Released for payment by Saif K." : "Blocked & flagged by Saif K.") + (override ? " (override)" : "");
    const log = addLog(inv.id, what, (override ? "Reason: " + reason : "Followed the recommendation") + (via ? ` · via ${via}` : ""));
    set({ dec, log, undo: { id: inv.id, left: 5 }, ov: null, clock: state.clock + 1 });
    ensureTimer();
  },
  /** Release several invoices that follow the recommendation (inbox bulk release, assistant). */
  bulkRelease(invs: Invoice[], via = "") {
    if (!invs.length) return;
    const t = clockText(state.clock);
    const dec = { ...state.dec };
    let log = state.log;
    invs.forEach((inv) => {
      dec[inv.id] = { action: "released", by: "Saif K.", t, day: "4 Dec", override: false, reason: "", fresh: true };
      const entry = { t, what: "Released for payment by Saif K.", sub: "Followed the recommendation" + (via ? ` · via ${via}` : "") };
      log = { ...log, [inv.id]: (log[inv.id] || []).concat([entry]) };
    });
    clearInterval(iv);
    set({ dec, log, undo: null, clock: state.clock + 1 });
  },
  /** Undo of a bulk release: put the decisions back as they were. */
  restoreDec(dec: DetailState["dec"]) {
    set({ dec });
  },
  undoDec(id: string) {
    const dec = { ...state.dec };
    delete dec[id];
    const log = addLog(id, "Decision undone by Saif K.", "Within the 5-second undo window");
    clearInterval(iv);
    set({ dec, log, undo: null });
  },
  reopen(id: string) {
    const dec = { ...state.dec };
    delete dec[id];
    const log = addLog(id, "Reopened by Saif K.", "Back in Needs you");
    set({ dec, log, undo: null, clock: state.clock + 1 });
  },

  /* override dialog */
  openOv(id: string, action: "released" | "blocked") {
    set({ ov: { id, action, reason: "", err: "" } });
  },
  closeOv() {
    set({ ov: null });
  },
  setOvReason(reason: string) {
    const o = state.ov;
    if (!o) return;
    set({ ov: { ...o, reason, err: o.err && reason.trim().length >= 10 ? "" : o.err } });
  },
  submitOv(inv: Invoice) {
    const o = state.ov;
    if (!o) return;
    const r = o.reason.trim();
    if (r.length < 10) {
      set({
        ov: {
          ...o,
          err: r.length
            ? "Add a bit more: at least 10 characters, so the AP lead and auditors can follow your reasoning."
            : "Write a reason before you go against the recommendation.",
        },
      });
      return;
    }
    actions.decide(inv, o.action, true, r);
  },

  /* confirm low-confidence fields */
  startEdit(inv: Invoice) {
    set({ editing: inv.id, edit: { total: fmt(inv.total), due: dmy(inv.due) }, editErr: "" });
  },
  setEdit(patch: Partial<DetailState["edit"]>) {
    set((s) => ({ edit: { ...s.edit, ...patch }, editErr: "" }));
  },
  cancelEdit() {
    set({ editing: null, editErr: "" });
  },
  saveEdit(inv: Invoice) {
    const tv = parseFloat(String(state.edit.total).replace(/['\s]/g, "").replace(",", "."));
    const dm = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(state.edit.due).trim());
    if (!isFinite(tv) || tv <= 0) {
      set({ editErr: "Enter the total as a number, for example 742.50." });
      return;
    }
    if (!dm || +dm[2] < 1 || +dm[2] > 12 || +dm[1] < 1 || +dm[1] > 31) {
      set({ editErr: "Enter the due date as dd.mm.yyyy, for example 29.12.2026." });
      return;
    }
    const t = clockText(state.clock);
    const confirmed = { ...state.confirmed, [inv.id]: { total: tv, due: dm[0], dueIso: `${dm[3]}-${dm[2]}-${dm[1]}`, t } };
    const changed: string[] = [];
    if (r2(tv) !== r2(inv.total)) changed.push(`total ${fmt(inv.total)} → ${fmt(tv)}`);
    if (dm[0] !== dmy(inv.due)) changed.push(`due ${dmy(inv.due)} → ${dm[0]}`);
    const log = addLog(
      inv.id,
      "Fields confirmed by Saif K.",
      changed.length ? "Corrected: " + changed.join(", ") : "Total and due date confirmed as read",
    );
    set({ confirmed, log, editing: null, editErr: "", clock: state.clock + 1 });
  },

  /* evidence */
  toggleCalled(inv: Invoice) {
    const called = { ...state.called };
    let log;
    if (called[inv.id]) {
      delete called[inv.id];
      log = addLog(inv.id, "Call mark removed by Saif K.", "");
    } else {
      called[inv.id] = clockText(state.clock);
      log = addLog(inv.id, "Supplier called by Saif K.", `On ${detailOf(inv).phone} from vendor record ${inv.vid}`);
    }
    set({ called, log, clock: state.clock + 1 });
  },
  report(id: string) {
    set((s) => ({ wrong: { ...s.wrong, [id]: true } }));
  },

  /* ask */
  setAsk(ask: string) {
    set({ ask });
  },
  sendAsk(inv: Invoice, q: string, kind?: AskKind) {
    const id = inv.id;
    const text = (q || "").trim();
    if (!text || state.thinking) return;
    const k = kind ?? classify(text);
    const chat = { ...state.chat };
    chat[id] = (chat[id] || []).concat([{ q: text, k, a: null }]);
    set({ chat, ask: "", thinking: id });
    clearTimeout(tAsk);
    tAsk = setTimeout(() => {
      const c2 = { ...state.chat };
      const arr = (c2[id] || []).slice();
      const last = arr.length - 1;
      if (last >= 0) arr[last] = { ...arr[last], ...answer(k, inv, state.confirmed[id]) };
      c2[id] = arr;
      set({ chat: c2, thinking: null });
    }, 700);
  },

  copy(text: string, key: string) {
    try {
      if (navigator.clipboard) void navigator.clipboard.writeText(text);
    } catch {
      /* ignore */
    }
    set({ copied: key });
    clearTimeout(tCopy);
    tCopy = setTimeout(() => set({ copied: null }), 1600);
  },

  /** Error view: Retry shows the loading view for 1.2 s, then the document. */
  retry(base: View) {
    set({ viewOv: { base, v: "loading" } });
    clearTimeout(tRetry);
    tRetry = setTimeout(() => set({ viewOv: { base, v: "normal" } }), 1200);
  },
};
