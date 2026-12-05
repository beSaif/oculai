/**
 * What the assistant panel and `/api/chat` send each other. Messages are in the
 * OpenAI chat format, which is what the Apertus gateway speaks.
 */

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface WireToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export type WireMessage =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; tool_calls?: WireToolCall[] }
  | { role: "tool"; tool_call_id: string; name: string; content: string };

export interface ChatRequest {
  messages: WireMessage[];
  /** What the user is looking at, as text (built in the browser). */
  screen: string;
  /** The interface language, for replies written without a model (offline) and error lines. */
  locale?: "en" | "de" | "fr";
}

/** One line of the response stream (newline-delimited JSON). */
export type ChatEvent =
  | { type: "meta"; live: boolean; model: string }
  | { type: "text"; delta: string }
  | { type: "tool_call"; call: ToolCall }
  | { type: "error"; message: string }
  | { type: "done" };

export const MAX_MESSAGES = 60;
export const MAX_SCREEN_CHARS = 9000;
export const MAX_MESSAGE_CHARS = 8000;
