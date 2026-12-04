"use client";

import { useSyncExternalStore } from "react";
import { PAST_DECISIONS } from "@/data/invoice-detail";
import { chf } from "@/lib/format";
import type { Invoice } from "@/lib/types";
import { evaluate, FIELD_KIND, FIELD_LABEL, swapText, validate, type Edits, type FieldKey } from "./engine";
import { answer, classify, clockText, detailOf, type AskKind } from "./logic";

/**
 * Session state of the invoice detail screen (the design's component state). It lives
 * in a module store so that decisions, activity and chats survive moving between
 * invoices with Previous / Next.
 */

export type DecAction = "released" | "blocked" | "lead" | "offset";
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
  /** Field edits and confirmations, per invoice. */
  fx: Record<string, Edits>;
  /** The field being edited inline. */
  draft: { id: string; k: FieldKey; v: string; err: string } | null;
  /** Right-hand panel tab. */
  panel: "checks" | "fields";
  /** Document panel: the original file, or the invoice rebuilt from the extracted fields. */
  docView: "original" | "parsed";
  /** Confidence in the decision card: gauge, or the three risks. */
  gauge: "meter" | "risks";
  /** View forced by Retry, valid while the ?view= it was set under is unchanged. */
  viewOv: { base: View; v: View } | null;
  copied: string | null;
  wrong: Record<string, boolean>;
  tabSel: Record<string, SideTab>;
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
  fx: {},
  draft: null,
  panel: "checks",
  docView: "original",
  gauge: "meter",
  viewOv: null,
  copied: null,
  wrong: {},
  tabSel: {},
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
    set({ hl: null, draft: null, ask: "", ov: null });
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
  /** Select a field from either document view: highlight it and show it in the fields list. */
  pick(k: FieldKey) {
    set({ hl: k, panel: "fields" });
  },
  setPanel(panel: DetailState["panel"]) {
    set({ panel });
  },
  setDocView(docView: DetailState["docView"]) {
    set({ docView });
  },
  setGauge(gauge: DetailState["gauge"]) {
    set({ gauge });
  },
  setSideTab(id: string, tab: SideTab) {
    set((s) => ({ tabSel: { ...s.tabSel, [id]: tab } }));
  },

  decide(inv: Invoice, action: "released" | "blocked" | "offset", override: boolean, reason = "") {
    const lead = override && chf(inv) > 10000;
    const t = clockText(state.clock);
    const dec = { ...state.dec };
    dec[inv.id] = { action: lead ? "lead" : action, by: "Saif K.", t, day: "4 Dec", override, reason, fresh: true };
    const what = lead
      ? "Sent to AP lead for approval by Saif K."
      : (action === "released"
          ? "Released for payment by Saif K."
          : action === "offset"
            ? "Credit note offset by Saif K."
            : "Blocked & flagged by Saif K.") + (override ? " (override)" : "");
    const log = addLog(inv.id, what, override ? "Reason: " + reason : "Followed the recommendation");
    set({ dec, log, undo: { id: inv.id, left: 5 }, ov: null, clock: state.clock + 1 });
    ensureTimer();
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

  /* field edits (#7): edit a value, or vouch for it as read */
  startField(id: string, k: FieldKey, v: string) {
    set({ draft: { id, k, v, err: "" }, hl: k, panel: "fields" });
  },
  setDraft(v: string) {
    set((s) => (s.draft ? { draft: { ...s.draft, v, err: "" } } : {}));
  },
  cancelField() {
    set({ draft: null });
  },
  saveField(inv: Invoice) {
    const dr = state.draft;
    if (!dr || dr.id !== inv.id) return;
    const res = validate(FIELD_KIND[dr.k], dr.v);
    if (!res.ok) {
      set({ draft: { ...dr, err: res.err } });
      return;
    }
    const before = evaluate(inv, state.fx[inv.id]).byKey[dr.k];
    if (res.v === before.v && before.human) {
      set({ draft: null });
      return;
    }
    actions.setField(inv, dr.k, res.v, res.v === before.read ? "confirm" : "edit");
  },
  confirmField(inv: Invoice, k: FieldKey) {
    actions.setField(inv, k, evaluate(inv, state.fx[inv.id]).byKey[k].v, "confirm");
  },
  setField(inv: Invoice, k: FieldKey, v: string, kind: "edit" | "confirm", note?: string) {
    const t = clockText(state.clock);
    const prev = evaluate(inv, state.fx[inv.id]);
    const fx = { ...state.fx, [inv.id]: { ...(state.fx[inv.id] || {}), [k]: { v, kind, t, by: "Saif K." } } };
    const next = evaluate(inv, fx[inv.id]);
    const label = FIELD_LABEL[k];
    const what = kind === "edit" ? `${label} corrected by Saif K.` : `${label} confirmed by Saif K.`;
    const sub =
      (note ? note + " · " : "") +
      (kind === "edit" ? `${prev.byKey[k].read} → ${v}` : `Kept as read: ${v}`) +
      (next.outcome !== prev.outcome ? ` · outcome now ${next.outcome === "fixed" ? "Payable after fix" : next.outcome === "pay" ? "Pay" : "Don't pay"}` : "");
    const log = addLog(inv.id, what, sub);
    set({ fx, log, draft: null, clock: state.clock + 1 });
  },
  revertField(inv: Invoice, k: FieldKey) {
    const cur = { ...(state.fx[inv.id] || {}) };
    if (!cur[k]) return;
    delete cur[k];
    const log = addLog(inv.id, `${FIELD_LABEL[k]} reset to the value read by the model`, "By Saif K.");
    set({ fx: { ...state.fx, [inv.id]: cur }, log, draft: null, clock: state.clock + 1 });
  },
  /** #8: accept the IBAN with OCR lookalikes swapped back. */
  acceptIbanFix(inv: Invoice) {
    const ev = evaluate(inv, state.fx[inv.id]);
    if (!ev.ibanFix) return;
    actions.setField(inv, "iban", ev.ibanFix.fixed, "edit", `OCR lookalikes ${swapText(ev.ibanFix)}`);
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
      if (last >= 0) arr[last] = { ...arr[last], ...answer(k, inv, evaluate(inv, state.fx[id])) };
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
