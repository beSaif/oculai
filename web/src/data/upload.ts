/** Mock data for the Upload screen (Upload.dc.html). */

export type SampleKind = "PDF" | "Photo" | "Scan";

export interface SampleFile {
  key: string;
  /** Invoice this file turns into once processed (from src/data/invoices.ts). */
  inv: string;
  name: string;
  kind: SampleKind;
  size: string;
  pages: number;
  /** Tick at which processing of this file starts. */
  at: number;
  /** Step at which the file stops with an error, or null. */
  failAt: number | null;
  retried?: boolean;
  removed?: boolean;
}

/** The "Try with 4 sample invoices" batch. */
export const SAMPLE_FILES: SampleFile[] = [
  { key: "f1", inv: "inv-001", name: "mueller_RE-2026-0412.pdf", kind: "PDF", size: "412 KB", pages: 1, at: 0, failAt: null },
  { key: "f2", inv: "inv-002", name: "lemaire_F-7781.pdf", kind: "PDF", size: "238 KB", pages: 1, at: 2, failAt: null },
  { key: "f3", inv: "inv-007", name: "IMG_4502.jpg", kind: "Photo", size: "3.1 MB", pages: 1, at: 4, failAt: null },
  { key: "f4", inv: "inv-009", name: "scan_0101.pdf", kind: "Scan", size: "1.8 MB", pages: 2, at: 6, failAt: 1 },
];

/** Tick of the frozen "processing" view. */
export const FROZEN_TICK = 11;

/** Milliseconds per processing tick. */
export const TICK_MS = 450;

export const STEPS = ["Uploaded", "Read (OCR)", "Extracted (Apertus)", "Checked against DB", "Decision"] as const;

export const ACTIVE_STEP_TEXT = [
  "Uploading…",
  "Reading text with OCR…",
  "Extracting fields with Apertus 8B…",
  "Checking vendor master, payments and POs…",
  "Deciding with Apertus 70B…",
] as const;

export const AP_INBOX_EMAIL = "ap-inbox@yourcompany.ch";
