import type { DetailState } from "@/components/invoice/store";
import type { InvoiceStatus } from "@/lib/types";

/**
 * Where an invoice is in the workflow, from the decisions taken so far (the invoice
 * store). An invoice waiting for the AP lead is still open.
 */
export function liveStatus(S: DetailState, id: string): InvoiceStatus {
  const d = S.dec[id];
  if (!d || d.action === "lead") return "open";
  if (d.action === "blocked") return "blocked";
  return d.override ? "overridden" : "released";
}

/** The same, in the words the assistant uses. */
export function statusWord(S: DetailState, id: string): "open" | "released" | "blocked" | "with_ap_lead" {
  const d = S.dec[id];
  if (!d) return "open";
  return d.action === "lead" ? "with_ap_lead" : d.action;
}
