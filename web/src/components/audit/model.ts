import type { LogEvent } from "@/lib/dataset-store";

/** The kinds of event the session log holds, as the filter chips name them. */
export type AuditKind = "released" | "blocked" | "reopened" | "corrected";

export const AUDIT_KINDS: ReadonlyArray<readonly [AuditKind, string]> = [
  ["released", "Released"],
  ["blocked", "Blocked"],
  ["reopened", "Reopened"],
  ["corrected", "Corrected"],
];

export const kindOf = (e: LogEvent): AuditKind =>
  e.kind === "edit" ? "corrected" : e.kind === "reopen" ? "reopened" : e.dec;
