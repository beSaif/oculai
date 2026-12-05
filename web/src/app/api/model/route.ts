import { connection } from "next/server";
import { llmConfig } from "@/lib/assistant/upstream";

/**
 * Whether a model endpoint is configured, read at request time from the same
 * environment variables the assistant uses. The sidebar and Settings show this, so they
 * never claim a model the assistant does not have.
 */
export async function GET() {
  await connection();
  const cfg = llmConfig();
  return Response.json({ live: !!cfg, model: cfg ? cfg.model : null }, { headers: { "cache-control": "no-store" } });
}
