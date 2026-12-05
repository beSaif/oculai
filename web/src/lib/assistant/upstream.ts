import { translate, type Locale } from "@/lib/i18n/core";
import { promptModeAddendum, SYSTEM_PROMPT } from "./prompt";
import type { ChatEvent, ToolCall, WireMessage } from "./protocol";
import { TOOL_BY_NAME, TOOLS } from "./tool-defs";

/**
 * Talks to the model: any OpenAI-compatible chat completions endpoint, which is how
 * Apertus is served (vLLM). Configured with the hackathon's environment variables.
 *
 *   LLM_BASE_URL    endpoint base URL, for example https://gateway.example/v1
 *   LLM_API_KEY     key for it (optional for a local server)
 *   LLM_NAME        model name
 *   LLM_TOOL_MODE   "native" (default: the `tools` parameter) or "prompt" (tools
 *                   described in the system prompt, for servers without tool parsing)
 *   LLM_TOOL_CHOICE "auto" to let the model decide on every step. By default the first
 *                   step after a user message must be a tool call (see FIRST_STEP)
 *   LLM_EXTRA_BODY  JSON merged into the request, for example
 *                   {"chat_template_kwargs":{"enable_thinking":false}}
 */
export interface LlmConfig {
  /** Make the first step of a turn a tool call. */
  forceFirst: boolean;
  url: string;
  key: string;
  model: string;
  mode: "native" | "prompt";
  extra: Record<string, unknown>;
}

export function llmConfig(): LlmConfig | null {
  const base = (process.env.LLM_BASE_URL || "").trim();
  const model = (process.env.LLM_NAME || "").trim();
  if (!base || !model) return null;
  let extra: Record<string, unknown> = {};
  try {
    if (process.env.LLM_EXTRA_BODY) extra = JSON.parse(process.env.LLM_EXTRA_BODY);
  } catch {
    extra = {};
  }
  const root = base.replace(/\/+$/, "");
  return {
    url: /\/chat\/completions$/.test(root) ? root : `${root}/chat/completions`,
    key: (process.env.LLM_API_KEY || "").trim(),
    model,
    mode: process.env.LLM_TOOL_MODE === "prompt" ? "prompt" : "native",
    forceFirst: process.env.LLM_TOOL_CHOICE !== "auto",
    extra,
  };
}

/* ---------- text that is really a tool call ---------- */

const TAGS: [open: string, close: string, kind: "call" | "apertus" | "think"][] = [
  ["<tool_call>", "</tool_call>", "call"],
  ["<|tools_prefix|>", "<|tools_suffix|>", "apertus"],
  ["<think>", "</think>", "think"],
];

let seq = 0;
const newId = () => `call_${Date.now().toString(36)}_${(seq++).toString(36)}`;

function asCalls(kind: "call" | "apertus" | "json", body: string): ToolCall[] {
  let v: unknown;
  try {
    v = JSON.parse(body.trim());
  } catch {
    return [];
  }
  const out: ToolCall[] = [];
  const add = (name: unknown, args: unknown) => {
    if (typeof name !== "string" || !TOOL_BY_NAME[name]) return;
    let a = args;
    if (typeof a === "string") {
      try {
        a = JSON.parse(a);
      } catch {
        a = {};
      }
    }
    out.push({ id: newId(), name, args: a && typeof a === "object" ? (a as Record<string, unknown>) : {} });
  };
  (Array.isArray(v) ? v : [v]).forEach((item) => {
    if (!item || typeof item !== "object") return;
    const o = item as Record<string, unknown>;
    if (typeof o.name === "string") add(o.name, o.arguments ?? o.parameters ?? {});
    // Apertus writes [{"function_name": {"arg": "value"}}].
    else if (kind !== "call") Object.entries(o).forEach(([name, args]) => add(name, args));
  });
  return out;
}

/**
 * Passes the model's text through, but holds back anything that is a tool call
 * written as text (a server without a tool parser leaks it) or hidden reasoning.
 */
export class TextGate {
  private buf = "";
  private started = false;
  private json = false;
  calls: ToolCall[] = [];

  push(delta: string): string {
    this.buf += delta;
    if (!this.started) {
      const t = this.buf.trimStart();
      if (!t) return "";
      this.started = true;
      // A reply that is nothing but JSON may be a bare tool call: decide at the end.
      this.json = t[0] === "{" || t[0] === "[";
    }
    if (this.json) return "";
    let out = "";
    for (;;) {
      let at = -1;
      let tag = TAGS[0];
      for (const t of TAGS) {
        const i = this.buf.indexOf(t[0]);
        if (i >= 0 && (at < 0 || i < at)) {
          at = i;
          tag = t;
        }
      }
      if (at < 0) {
        // Keep back a tail that could be the start of a tag.
        let hold = 0;
        const lt = this.buf.lastIndexOf("<");
        if (lt >= 0 && TAGS.some((t) => t[0].startsWith(this.buf.slice(lt)))) hold = this.buf.length - lt;
        out += this.buf.slice(0, this.buf.length - hold);
        this.buf = this.buf.slice(this.buf.length - hold);
        return out;
      }
      out += this.buf.slice(0, at);
      const end = this.buf.indexOf(tag[1], at + tag[0].length);
      if (end < 0) {
        this.buf = this.buf.slice(at);
        return out;
      }
      if (tag[2] !== "think") this.calls.push(...asCalls(tag[2], this.buf.slice(at + tag[0].length, end)));
      this.buf = this.buf.slice(end + tag[1].length);
    }
  }

  /** End of the reply: returns the text still held back. */
  flush(): string {
    const rest = this.buf;
    this.buf = "";
    if (this.json) {
      const calls = asCalls("json", rest);
      if (calls.length) {
        this.calls.push(...calls);
        return "";
      }
      return rest;
    }
    for (const t of TAGS) {
      if (rest.startsWith(t[0])) {
        // The closing tag never came.
        if (t[2] !== "think") this.calls.push(...asCalls(t[2], rest.slice(t[0].length)));
        return "";
      }
    }
    return rest;
  }
}

/* ---------- request ---------- */

/** For prompt mode: tool calls and results become plain text turns. */
function flatten(messages: WireMessage[]): { role: string; content: string }[] {
  const out: { role: string; content: string }[] = [];
  for (const m of messages) {
    if (m.role === "assistant") {
      const calls = (m.tool_calls || []).map((c) => `<tool_call>{"name": ${JSON.stringify(c.function.name)}, "arguments": ${c.function.arguments || "{}"}}</tool_call>`);
      out.push({ role: "assistant", content: [m.content, ...calls].filter(Boolean).join("\n") });
    } else if (m.role === "tool") {
      const text = `<tool_result name="${m.name}">\n${m.content}\n</tool_result>`;
      const prev = out[out.length - 1];
      if (prev && prev.role === "user" && prev.content.startsWith("<tool_result")) prev.content += "\n" + text;
      else out.push({ role: "user", content: text });
    } else out.push({ role: "user", content: m.content });
  }
  return out;
}

/*
 * FIRST_STEP. Left to choose, Apertus tends to answer from the context and from memory
 * instead of looking things up, and then invents details. So the first step after a user
 * message must be a tool call (tool_choice "required"). For a message that needs no tool
 * there is `reply_directly`, whose text is passed on as the answer. Later steps of the
 * turn, once tool results are in, are free.
 */
const REPLY = "reply_directly";
const REPLY_TOOL = {
  type: "function",
  function: {
    name: REPLY,
    description:
      "Answer in words without any other tool. Use it for greetings (hi, hey, hello), thanks and questions about what you can do or how you can help: describe your abilities in words, never by calling the other tools. A follow-up question about an invoice or about the queue still needs get_invoice or find_invoices, because the data may have changed. Never for anything about an invoice, a list of invoices, a page or an action: those have their own tools, and you do not know the facts without them. If the user says show, list, open, go to or where, that is open_page or show_on_invoice, not this.",
    parameters: { type: "object", properties: { message: { type: "string", description: "Your answer to the user." } }, required: ["message"] },
  },
};

function body(cfg: LlmConfig, messages: WireMessage[]): Record<string, unknown> {
  const common = { model: cfg.model, stream: true, temperature: 0, max_tokens: 900, ...cfg.extra };
  const first = cfg.forceFirst && messages[messages.length - 1]?.role === "user";
  if (cfg.mode === "prompt")
    return { ...common, messages: [{ role: "system", content: SYSTEM_PROMPT + promptModeAddendum() }, ...flatten(messages)] };
  return {
    ...common,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      // The tool name is ours, not part of the wire format.
      ...messages.map((m) => (m.role === "tool" ? { role: "tool", tool_call_id: m.tool_call_id, content: m.content } : m)),
    ],
    tools: [...TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } })), ...(first ? [REPLY_TOOL] : [])],
    tool_choice: first ? "required" : "auto",
    // One call per step. Left free, Apertus answers "what can you do?" by calling every tool at once.
    parallel_tool_calls: false,
  };
}

interface Delta {
  content?: string | null;
  tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[];
}

/** Streams one model turn as chat events. Throws nothing: problems become an error event. */
export async function* streamModel(cfg: LlmConfig, messages: WireMessage[], signal: AbortSignal, locale: Locale = "en"): AsyncGenerator<ChatEvent> {
  let res: Response;
  try {
    res = await fetch(cfg.url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cfg.key ? { authorization: `Bearer ${cfg.key}` } : {}) },
      body: JSON.stringify(body(cfg, messages)),
      signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]),
    });
  } catch (e) {
    if (signal.aborted) return;
    yield { type: "error", message: translate(locale, "Can’t reach the model at {host} ({detail}).", { host: new URL(cfg.url).host, detail: e instanceof Error ? e.message : "network error" }) };
    return;
  }
  if (!res.ok || !res.body) {
    const detail = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 240);
    yield { type: "error", message: detail ? translate(locale, "The model endpoint answered {status}: {detail}", { status: res.status, detail }) : translate(locale, "The model endpoint answered {status}", { status: res.status }) };
    return;
  }

  const gate = new TextGate();
  const native = new Map<number, { id: string; name: string; args: string }>();
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const raw of lines) {
        const line = raw.trim();
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        let delta: Delta | undefined;
        try {
          delta = JSON.parse(data).choices?.[0]?.delta;
        } catch {
          continue;
        }
        if (!delta) continue;
        if (typeof delta.content === "string" && delta.content) {
          const text = gate.push(delta.content);
          if (text) yield { type: "text", delta: text };
        }
        for (const tc of delta.tool_calls || []) {
          // The id and name come once, the arguments in pieces.
          const i = tc.index ?? 0;
          const cur = native.get(i) ?? { id: "", name: "", args: "" };
          if (tc.id) cur.id = tc.id;
          if (tc.function?.name) cur.name = tc.function.name;
          if (tc.function?.arguments) cur.args += tc.function.arguments;
          native.set(i, cur);
        }
      }
    }
  } catch (e) {
    if (signal.aborted) return;
    yield { type: "error", message: translate(locale, "The answer stopped early ({detail}).", { detail: e instanceof Error ? e.message : "stream error" }) };
    return;
  }

  const rest = gate.flush();
  if (rest) yield { type: "text", delta: rest };

  const calls: ToolCall[] = [...gate.calls];
  [...native.entries()]
    .sort((a, b) => a[0] - b[0])
    .forEach(([, c]) => {
      if (!c.name) return;
      let args: Record<string, unknown> = {};
      try {
        const v = c.args ? JSON.parse(c.args) : {};
        if (v && typeof v === "object") args = v;
      } catch {
        args = { _unreadable_arguments: c.args.slice(0, 200) };
      }
      calls.push({ id: c.id || newId(), name: c.name, args });
    });
  const real = calls.filter((c) => c.name !== REPLY);
  if (!real.length) {
    // The model chose to answer in words: pass the text on, a few words at a time.
    const message = calls.map((c) => (typeof c.args.message === "string" ? c.args.message : "")).join("\n\n").trim();
    for (const piece of message.match(/\S+\s*|\s+/g) ?? []) yield { type: "text", delta: piece };
  }
  for (const call of real) yield { type: "tool_call", call };
}
