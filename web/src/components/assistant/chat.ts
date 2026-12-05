"use client";

import { useSyncExternalStore } from "react";
import type { ChatEvent, ChatRequest, ToolCall, WireMessage } from "@/lib/assistant/protocol";
import { missingArgs, TOOL_BY_NAME } from "@/lib/assistant/tool-defs";
import { getLocale, translate, type Vars } from "@/lib/i18n";
import { describeScreen } from "./screen";
import { planWrite, resolveInvoice, runTool, showForProposal, type InvoiceRow, type Proposal, type ToolEnv } from "./tools";

/**
 * The conversation and the loop that drives it: ask the model, run the tools it
 * calls here in the browser, send the results back, until it answers in words.
 * It lives in a module store so it survives moving between pages.
 */

export type Item =
  | { id: number; kind: "user"; text: string }
  | { id: number; kind: "assistant"; text: string; streaming: boolean }
  | { id: number; kind: "step"; label: string; ok: boolean; running: boolean }
  | { id: number; kind: "list"; rows: InvoiceRow[] }
  | { id: number; kind: "proposal"; proposal: Proposal; state: "pending" | "approved" | "cancelled" | "failed"; err: string }
  | { id: number; kind: "ask"; question: string; options: string[]; answer: string | null }
  | { id: number; kind: "error"; text: string };

export interface ChatState {
  items: Item[];
  busy: boolean;
  /** The loop is waiting for the user (a question or a confirm card). */
  waiting: "ask" | "proposal" | null;
  meta: { live: boolean; model: string } | null;
}

const MAX_STEPS = 6;
/** Text the user reads, in the interface language at the moment it is shown. */
const tr = (en: string, vars?: Vars) => translate(getLocale(), en, vars);
const MAX_RESULT_CHARS = 6000;
const EMPTY: ChatState = { items: [], busy: false, waiting: null, meta: null };

let state = EMPTY;
let wire: WireMessage[] = [];
let nextId = 1;
let env: ToolEnv | null = null;
let abort: AbortController | null = null;
/** What the user said in the current turn (their message and their answers to questions). */
let userSaid = "";

/**
 * A question is not an instruction. "Should I pay this?" must be answered, never turned
 * into a release card, whatever the model decides; "Can you release it?" is a request.
 */
function isQuestionOnly(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (/^(can|could|would|will) you\b|^please\b|^(kannst|könntest|würdest) du\b|^bitte\b|^(peux|pourrais)-tu\b|^(pouvez|pourriez)-vous\b|^(puoi|potresti)\b/.test(t)) return false;
  return /\?\s*$/.test(t) || /^(should|shall|why|what|which|who|when|where|how|is|are|do|does|did|can i|can we|may i|soll|sollte|warum|wieso|was|wer|wann|wie|ist|darf|kann ich|pourquoi|dois|devrais|est-ce|qui|quand|comment|quel|perch[eé]|devo|dovrei|chi|quando|come|cosa)\b/.test(t);
}
/** Goes up on "New chat", so a loop that is still winding down stops writing. */
let epoch = 0;
let answerAsk: ((text: string | null) => void) | null = null;
let answerProposal: ((v: { approved: boolean; said?: string }) => void) | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<ChatState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useChat = () => useSyncExternalStore(subscribe, () => state, () => EMPTY);

// Distributes over the union, so each kind keeps its own fields.
type NewItem = Item extends infer T ? (T extends Item ? Omit<T, "id"> : never) : never;

function add(item: NewItem): number {
  const id = nextId++;
  set({ items: [...state.items, { ...item, id } as Item] });
  return id;
}
function patch(id: number, p: Record<string, unknown>) {
  set({ items: state.items.map((x) => (x.id === id ? ({ ...x, ...p } as Item) : x)) });
}

/** How the tools reach the router. */
export function setToolEnv(e: ToolEnv) {
  env = e;
}

/* ---------- one model turn ---------- */

async function modelTurn(signal: AbortSignal): Promise<{ text: string; calls: ToolCall[]; failed: boolean }> {
  let text = "";
  let itemId = 0;
  let failed = false;
  const calls: ToolCall[] = [];
  const onEvent = (ev: ChatEvent) => {
    if (ev.type === "meta") set({ meta: { live: ev.live, model: ev.model } });
    else if (ev.type === "text") {
      text += ev.delta;
      if (!itemId) itemId = add({ kind: "assistant", text, streaming: true });
      else patch(itemId, { text });
    } else if (ev.type === "tool_call") calls.push(ev.call);
    else if (ev.type === "error") {
      failed = true;
      add({ kind: "error", text: ev.message });
    }
  };

  try {
    const body: ChatRequest = { messages: wire, screen: describeScreen(), locale: getLocale() };
    const res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
    if (!res.ok || !res.body) throw new Error(tr("The assistant service answered {status}.", { status: res.status }));
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          onEvent(JSON.parse(line) as ChatEvent);
        } catch {
          /* a broken line is skipped */
        }
      }
    }
  } catch (e) {
    if (!signal.aborted) {
      failed = true;
      add({ kind: "error", text: e instanceof Error ? e.message : tr("The assistant could not be reached.") });
    }
  }
  if (itemId) patch(itemId, { streaming: false, text: text.trim() });
  // A turn cut short has no complete tool calls.
  return { text: text.trim(), calls: signal.aborted ? [] : calls, failed };
}

/* ---------- tool calls ---------- */

const json = (v: unknown) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > MAX_RESULT_CHARS ? s.slice(0, MAX_RESULT_CHARS) + " …(cut)" : s;
};

async function handleCall(call: ToolCall, signal: AbortSignal): Promise<string> {
  const def = TOOL_BY_NAME[call.name];
  if (!def) return json({ error: `There is no tool called "${call.name}".` });
  if (signal.aborted) return json({ error: "Stopped by the user before this ran." });
  // Refused quietly: nothing is shown, the model is told why and answers on the next step.
  let missing = missingArgs(def, call.args);
  // No invoice_id means the invoice open on screen, when there is one.
  if (missing.includes("invoice_id") && resolveInvoice("")) {
    call = { ...call, args: { ...call.args, invoice_id: "" } };
    missing = missing.filter((k) => k !== "invoice_id");
  }
  if (missing.length)
    return json({
      error: `Not run: ${missing.join(", ")} is required and was empty or a placeholder. Do not call a tool without a real value. An invoice number or vendor name the user gave works as invoice_id. If you need no tool, answer the user in words; if you do not know which invoice they mean, call ask_user.`,
    });

  if (def.cls === "ask") {
    const question = typeof call.args.question === "string" ? call.args.question : tr("Can you tell me more?");
    const options = Array.isArray(call.args.options) ? call.args.options.filter((o): o is string => typeof o === "string").slice(0, 4) : [];
    const id = add({ kind: "ask", question, options, answer: null });
    set({ waiting: "ask" });
    const answer = await new Promise<string | null>((resolve) => (answerAsk = resolve));
    answerAsk = null;
    set({ waiting: null });
    if (answer == null) return "The user did not answer.";
    userSaid = answer;
    patch(id, { answer });
    return answer;
  }

  if (def.cls === "write") {
    if (call.name === "propose_decision" && isQuestionOnly(userSaid))
      return json({
        error:
          "Not shown to the user: they asked a question, they did not ask to release or block anything. Answer the question instead. If it is about an invoice, call get_invoice and explain your recommendation.",
      });
    const plan = planWrite(call);
    if ("refuse" in plan) {
      add({ kind: "step", label: tr("Not possible as asked"), ok: false, running: false });
      return json({ error: plan.refuse });
    }
    if (plan.show && env) await showForProposal(plan.show, env);
    const id = add({ kind: "proposal", proposal: plan.proposal, state: "pending", err: "" });
    set({ waiting: "proposal" });
    const v = await new Promise<{ approved: boolean; said?: string }>((resolve) => (answerProposal = resolve));
    answerProposal = null;
    set({ waiting: null });
    if (!v.approved) {
      patch(id, { state: "cancelled" });
      return json({
        approved: false,
        note: "The user pressed Cancel on the card. Nothing was changed.",
        ...(v.said ? { user_said: v.said, next: "Respond to what the user said." } : { tell_user: tr("Okay, nothing was changed.") }),
      });
    }
    const result = plan.apply() as { approved?: boolean; error?: string };
    patch(id, result.approved === false ? { state: "failed", err: result.error ?? tr("It could not be applied.") } : { state: "approved", err: "" });
    return json(result);
  }

  const id = add({ kind: "step", label: tr("Working…"), ok: true, running: true });
  if (!env) {
    patch(id, { label: tr("The app is not ready"), ok: false, running: false });
    return json({ error: "The app is not ready." });
  }
  try {
    const out = await runTool(call, env);
    patch(id, { label: out.label, ok: out.ok, running: false });
    if (out.list?.length) add({ kind: "list", rows: out.list });
    return json(out.result);
  } catch (e) {
    patch(id, { label: tr("That did not work"), ok: false, running: false });
    return json({ error: e instanceof Error ? e.message : "The tool failed." });
  }
}

/* ---------- the loop ---------- */

async function run() {
  abort = new AbortController();
  const { signal } = abort;
  const mine = epoch;
  const record = (m: WireMessage) => {
    if (epoch === mine) wire.push(m);
  };
  set({ busy: true });
  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      const { text, calls, failed } = await modelTurn(signal);
      record({
        role: "assistant",
        // Every turn is recorded, so user and assistant messages keep alternating.
        content: text || (calls.length ? "" : failed ? "(The answer failed.)" : signal.aborted ? "(Stopped by the user.)" : "(No answer.)"),
        ...(calls.length ? { tool_calls: calls.map((c) => ({ id: c.id, type: "function" as const, function: { name: c.name, arguments: JSON.stringify(c.args) } })) } : {}),
      });
      if (!text && !calls.length && !failed && !signal.aborted) add({ kind: "error", text: tr("The model gave no answer. Try asking again.") });
      if (!calls.length) break;
      // One at a time, in order: a later call may depend on what an earlier one showed.
      for (const call of calls) {
        const content = await handleCall(call, signal);
        record({ role: "tool", tool_call_id: call.id, name: call.name, content });
      }
      if (signal.aborted || epoch !== mine) break;
      if (step === MAX_STEPS - 1) add({ kind: "error", text: tr("I stopped after several steps without finishing. Tell me how to go on.") });
    }
  } finally {
    // Keep the history bounded without cutting a tool call from its result.
    if (wire.length > 48) {
      wire = wire.slice(-40);
      while (wire.length && wire[0].role !== "user") wire.shift();
    }
    if (epoch === mine) {
      abort = null;
      set({ busy: false, waiting: null });
    }
  }
}

export const chat = {
  /** A message typed by the user, or a quick reply. */
  send(raw: string) {
    const text = raw.trim();
    if (!text) return;
    if (answerAsk) {
      answerAsk(text);
      return;
    }
    if (answerProposal) {
      // Typing instead of approving declines the card and tells the model what was said.
      add({ kind: "user", text });
      userSaid = text;
      answerProposal({ approved: false, said: text });
      return;
    }
    if (state.busy) return;
    add({ kind: "user", text });
    userSaid = text;
    wire.push({ role: "user", content: text });
    void run();
  },

  approve() {
    if (answerProposal) answerProposal({ approved: true });
  },
  decline() {
    answerProposal?.({ approved: false });
  },

  stop() {
    abort?.abort();
    answerAsk?.(null);
    answerProposal?.({ approved: false });
  },

  reset() {
    chat.stop();
    epoch++;
    abort = null;
    wire = [];
    set({ items: [], busy: false, waiting: null });
  },
};
