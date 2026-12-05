import { offlineReply } from "@/lib/assistant/offline";
import { withScreen } from "@/lib/assistant/prompt";
import { MAX_MESSAGE_CHARS, MAX_MESSAGES, MAX_SCREEN_CHARS, type ChatEvent, type WireMessage, type WireToolCall } from "@/lib/assistant/protocol";
import { llmConfig, streamModel } from "@/lib/assistant/upstream";
import { LOCALES, translate, type Locale } from "@/lib/i18n/core";

/**
 * One model turn of the assistant. The browser sends the conversation and what is on
 * screen; this adds the system prompt and the tool schemas (they never come from the
 * browser), asks the model and streams back text and tool calls as JSON lines. The
 * tools themselves run in the browser, where the app state is.
 */
export const maxDuration = 120;

const clip = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

function cleanMessages(raw: unknown): WireMessage[] | null {
  if (!Array.isArray(raw) || !raw.length) return null;
  const out: WireMessage[] = [];
  for (const m of raw.slice(-MAX_MESSAGES)) {
    if (!m || typeof m !== "object") return null;
    const o = m as Record<string, unknown>;
    if (o.role === "user") out.push({ role: "user", content: clip(o.content, MAX_MESSAGE_CHARS) });
    else if (o.role === "tool") out.push({ role: "tool", tool_call_id: clip(o.tool_call_id, 80), name: clip(o.name, 60), content: clip(o.content, MAX_MESSAGE_CHARS) });
    else if (o.role === "assistant") {
      const calls: WireToolCall[] = [];
      for (const c of Array.isArray(o.tool_calls) ? o.tool_calls : []) {
        const fn = (c as { function?: Record<string, unknown> })?.function;
        if (!fn) continue;
        calls.push({ id: clip((c as { id?: unknown }).id, 80), type: "function", function: { name: clip(fn.name, 60), arguments: clip(fn.arguments, 4000) || "{}" } });
      }
      out.push({ role: "assistant", content: clip(o.content, MAX_MESSAGE_CHARS), ...(calls.length ? { tool_calls: calls } : {}) });
    } else return null;
  }
  // A conversation cut in the middle must not start with an answer to a call that is gone.
  while (out.length && out[0].role !== "user") out.shift();
  return out.length ? out : null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(req: Request) {
  let payload: { messages?: unknown; screen?: unknown; locale?: unknown };
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "Send JSON." }, { status: 400 });
  }
  const messages = cleanMessages(payload.messages);
  if (!messages) return Response.json({ error: "messages must be a non-empty list of chat messages." }, { status: 400 });
  const screen = clip(payload.screen, MAX_SCREEN_CHARS);
  const locale: Locale = (LOCALES as readonly unknown[]).includes(payload.locale) ? (payload.locale as Locale) : "en";
  const cfg = llmConfig();
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (ev: ChatEvent) => controller.enqueue(encoder.encode(JSON.stringify(ev) + "\n"));
      try {
        send({ type: "meta", live: !!cfg, model: cfg ? cfg.model : "OculAI risk & checks engine" });
        if (cfg) {
          for await (const ev of streamModel(cfg, withScreen(messages, screen), req.signal, locale)) send(ev);
        } else {
          for (const ev of offlineReply(messages, screen, locale)) {
            if (ev.type !== "text") {
              send(ev);
              continue;
            }
            // Written out a few words at a time, like a model would.
            for (const piece of ev.delta.match(/\S+\s*|\s+/g) ?? []) {
              if (req.signal.aborted) break;
              send({ type: "text", delta: piece });
              await sleep(14);
            }
          }
        }
        send({ type: "done" });
      } catch (e) {
        if (!req.signal.aborted) send({ type: "error", message: e instanceof Error ? e.message : translate(locale, "Something went wrong.") });
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed by the client */
        }
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}
