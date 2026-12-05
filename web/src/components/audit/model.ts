import type { LogEvent } from "@/lib/dataset-store";

/** The kinds of event the session log holds, as the filter chips name them. */
export type AuditKind = "released" | "blocked" | "reopened" | "corrected" | "settings" | "uploaded";

export const AUDIT_KINDS: ReadonlyArray<readonly [AuditKind, string]> = [
  ["released", "Released"],
  ["blocked", "Blocked"],
  ["reopened", "Reopened"],
  ["corrected", "Corrected"],
  ["settings", "Settings"],
  ["uploaded", "Uploaded"],
];

export const kindOf = (e: LogEvent): AuditKind =>
  e.kind === "edit" ? "corrected" : e.kind === "reopen" ? "reopened" : e.kind === "policy" ? "settings" : e.kind === "upload" ? "uploaded" : e.dec;
