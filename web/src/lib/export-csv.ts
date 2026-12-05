/**
 * CSV export of invoices: a registry of columns, presets that pick some of them, and a writer
 * with the options accounting tools ask for (delimiter, date and decimal format, BOM).
 * Pure: no React, no storage. The inbox's export dialog and the assistant both build on it.
 */
import { DOC_FIELDS, type DocField, type DocRow, type DocView, type Extraction, type Flat } from "./dataset";

/* ---------- columns ---------- */

export type ColumnGroup = "Invoice" | "Vendor" | "Payment" | "Decision" | "Checks";
export const COLUMN_GROUPS: readonly ColumnGroup[] = ["Invoice", "Vendor", "Payment", "Decision", "Checks"];

/** How a value is written: text is guarded against formula injection, dates and amounts follow the options. */
export type ColumnKind = "text" | "date" | "amount" | "int";

/** One invoice to export: the full view and its inbox row (status, CHF total, risk). */
export interface ExportItem {
  view: DocView;
  row: DocRow;
}

export interface ExportColumn {
  /** Stable id, also used in saved presets. */
  key: string;
  /** Header cell in the file. */
  header: string;
  /** Name in the column picker, English (translatable with `t`). */
  label: string;
  group: ColumnGroup;
  kind: ColumnKind;
  get(view: DocView, row: DocRow): string | number | null;
}

/** Header names for the extraction fields; the three the inbox already used keep their short names. */
const FIELD_HEADER: Partial<Record<DocField, string>> = { name: "vendor", issued_on: "issued", due_on: "due" };
const FIELD_GROUP: Record<string, ColumnGroup> = { Supplier: "Vendor", Invoice: "Invoice", Amounts: "Invoice", Payment: "Payment" };
const FIELD_KIND: Partial<Record<DocField, ColumnKind>> = { issued_on: "date", due_on: "date", subtotal: "amount", total: "amount" };

const num = (s: string | null) => (s == null || s === "" ? null : Number(s));

/** The flat fields back in the challenge's extraction shape (data/extraction.schema.json), key order included. */
export function extractionOf(f: Flat): Extraction {
  return {
    number: f.number,
    issued_on: f.issued_on,
    due_on: f.due_on,
    currency: f.currency as Extraction["currency"],
    issuer: {
      name: f.name,
      address: { street: f.street, house_number: f.house_number, zip: f.zip, city: f.city, country: f.country },
      uid: f.uid,
    },
    subtotal: num(f.subtotal),
    total: num(f.total),
    payment: { iban: f.iban, reference: f.reference },
  };
}

/**
 * JSON as the challenge files write it (Python's `json.dumps(..., separators=(",", ":"), ensure_ascii=False)`):
 * compact, and amounts are floats, so a whole number keeps its `.0` (42508.0, not 42508).
 */
export function challengeJson(v: unknown): string {
  if (typeof v === "number") return Number.isInteger(v) ? `${v}.0` : String(v);
  if (Array.isArray(v)) return `[${v.map(challengeJson).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.entries(v)
      .map(([k, x]) => `${JSON.stringify(k)}:${challengeJson(x)}`)
      .join(",")}}`;
  return JSON.stringify(v ?? null);
}

const fieldColumns: ExportColumn[] = DOC_FIELDS.map((d) => {
  const kind = FIELD_KIND[d.k] ?? "text";
  return {
    key: FIELD_HEADER[d.k] ?? d.k,
    header: FIELD_HEADER[d.k] ?? d.k,
    label: d.label,
    group: FIELD_GROUP[d.group] ?? "Invoice",
    kind,
    get: (v: DocView) => (kind === "amount" ? num(v.flat[d.k]) : v.flat[d.k]),
  };
});

const col = (key: string, label: string, group: ColumnGroup, kind: ColumnKind, get: ExportColumn["get"]): ExportColumn => ({
  key,
  header: key,
  label,
  group,
  kind,
  get,
});

/** Every fixed column. Check columns come from the data: `checkColumns(items)`. */
export const BASE_COLUMNS: readonly ExportColumn[] = [
  col("id", "Document ID", "Invoice", "text", (v) => v.rec.id),
  ...fieldColumns.filter((c) => c.group === "Invoice"),
  col("total_chf", "Total in CHF", "Invoice", "amount", (_v, r) => (r.ds.noTotal ? null : r.chf)),
  col("extraction", "Extraction (challenge JSON)", "Invoice", "text", (v) => challengeJson(extractionOf(v.flat))),
  ...fieldColumns.filter((c) => c.group === "Vendor"),
  col("vendor_id", "Vendor ID", "Vendor", "text", (_v, r) => r.vid),
  ...fieldColumns.filter((c) => c.group === "Payment"),
  col("decision", "Decision", "Decision", "text", (v) => v.decision),
  col("disposition", "Disposition (challenge)", "Decision", "text", (v) => v.decision),
  col("status", "Status", "Decision", "text", (_v, r) => r.status),
  col("reason", "Reason", "Decision", "text", (_v, r) => r.ds.issue),
  col("risk_score", "Risk score", "Decision", "int", (_v, r) => r.risks.score),
  col("risk_level", "Risk level", "Decision", "text", (_v, r) => r.risks.band),
];

export const CHECK_PREFIX = "check:";

/**
 * One column per check found on the items, in the order they first appear. Built from the data,
 * so checks added later (company-defined ones included) show up without a change here.
 */
export function checkColumns(items: readonly ExportItem[]): ExportColumn[] {
  const seen = new Map<string, string>();
  for (const { view } of items) for (const c of view.checks) if (!seen.has(c.key)) seen.set(c.key, c.label);
  return [...seen].map(([key, label]) => ({
    key: CHECK_PREFIX + key,
    header: CHECK_PREFIX + key,
    label,
    group: "Checks" as const,
    kind: "text" as const,
    get: (v: DocView) => v.checks.find((c) => c.key === key)?.st ?? null,
  }));
}

/** The fixed columns plus the check columns of these items. */
export const columnsFor = (items: readonly ExportItem[]): ExportColumn[] => [...BASE_COLUMNS, ...checkColumns(items)];

/* ---------- options ---------- */

export type Delimiter = ";" | "," | "\t";
export type DateFormat = "iso" | "swiss";
export type DecimalSep = "." | ",";

export interface CsvOptions {
  delimiter: Delimiter;
  dateFormat: DateFormat;
  decimal: DecimalSep;
  /** UTF-8 byte order mark, so Excel reads umlauts right. */
  bom: boolean;
  header: boolean;
}

export const DEFAULT_OPTIONS: CsvOptions = { delimiter: ";", dateFormat: "iso", decimal: ".", bom: true, header: true };

/** What is wrong with these options, in English (translatable), or null. */
export function optionsError(o: CsvOptions): string | null {
  if (o.decimal === "," && o.delimiter === ",") return "A comma can’t be both the decimal separator and the delimiter.";
  return null;
}

/* ---------- writing ---------- */

const BOM = "﻿";
const EOL = "\r\n";

/** A cell a spreadsheet would run as a formula gets a leading apostrophe (OWASP CSV injection). */
const FORMULA_START = /^[=+\-@\t\r]/;
export const guardText = (s: string) => (FORMULA_START.test(s) ? `'${s}` : s);

function formatCell(c: ExportColumn, v: string | number | null, o: CsvOptions): string {
  if (v == null || v === "") return "";
  if (c.kind === "amount" || c.kind === "int") {
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n)) return guardText(String(v));
    const s = c.kind === "amount" ? n.toFixed(2) : String(Math.round(n));
    return o.decimal === "," ? s.replace(".", ",") : s;
  }
  const s = String(v);
  if (c.kind === "date" && o.dateFormat === "swiss") {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  }
  return guardText(s);
}

/** RFC 4180: quote a field holding the delimiter, a quote or a line break; double the quotes. */
export function quote(s: string, delimiter: Delimiter): string {
  return s.includes(delimiter) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The lines of the file, without BOM or line endings. */
export function csvLines(items: readonly ExportItem[], columns: readonly ExportColumn[], o: CsvOptions): string[] {
  const line = (cells: string[]) => cells.map((s) => quote(s, o.delimiter)).join(o.delimiter);
  const out: string[] = [];
  if (o.header) out.push(line(columns.map((c) => guardText(c.header))));
  for (const { view, row } of items) out.push(line(columns.map((c) => formatCell(c, c.get(view, row), o))));
  return out;
}

/** The whole file: CRLF line endings, a final line break, BOM when asked. Throws on invalid options. */
export function toCsv(items: readonly ExportItem[], columns: readonly ExportColumn[], opts: Partial<CsvOptions> = {}): string {
  const o = { ...DEFAULT_OPTIONS, ...opts };
  const err = optionsError(o);
  if (err) throw new Error(err);
  const lines = csvLines(items, columns, o);
  return (o.bom ? BOM : "") + lines.map((l) => l + EOL).join("");
}

/* ---------- presets ---------- */

/** A preset's columns: column keys, plus `check:*` for every check present on the data. */
export const ALL_CHECKS = "check:*";

export interface ExportChoice {
  columns: string[];
  opts: CsvOptions;
}

export interface ExportPreset extends ExportChoice {
  id: string;
  /** English for the built-in ones (translatable), the user's text for saved ones. */
  name: string;
  note?: string;
  builtin?: true;
}

const ALL_FIELDS = fieldColumns.map((c) => c.key);

export const BUILTIN_PRESETS: readonly ExportPreset[] = [
  {
    id: "summary",
    name: "Summary",
    note: "The inbox columns: vendor, number, due, total, decision, status, reason.",
    builtin: true,
    columns: ["id", "vendor", "number", "due", "currency", "total", "decision", "status", "reason"],
    opts: { ...DEFAULT_OPTIONS },
  },
  {
    id: "full",
    name: "Full extraction",
    note: "Every extracted field, the decision, the risk score and each check.",
    builtin: true,
    columns: ["id", ...ALL_FIELDS, "total_chf", "decision", "status", "reason", "risk_score", "risk_level", ALL_CHECKS],
    opts: { ...DEFAULT_OPTIONS },
  },
  {
    id: "challenge",
    name: "Challenge format",
    note: "id, extraction, disposition, like data/train.csv.",
    builtin: true,
    columns: ["id", "extraction", "disposition"],
    opts: { delimiter: ",", dateFormat: "iso", decimal: ".", bom: false, header: true },
  },
  {
    id: "accounting",
    name: "Accounting import",
    note: "Payment data for the bookkeeping, semicolons and Swiss dates.",
    builtin: true,
    columns: ["vendor", "uid", "iban", "reference", "number", "issued", "due", "currency", "total", "decision"],
    opts: { delimiter: ";", dateFormat: "swiss", decimal: ".", bom: true, header: true },
  },
];

export const presetById = (id: string) => BUILTIN_PRESETS.find((p) => p.id === id);

/** A choice's column keys against the columns at hand: `check:*` expanded, unknown keys dropped. */
export function resolveColumns(keys: readonly string[], available: readonly ExportColumn[]): ExportColumn[] {
  const byKey = new Map(available.map((c) => [c.key, c]));
  const out: ExportColumn[] = [];
  const add = (c: ExportColumn | undefined) => c && !out.includes(c) && out.push(c);
  for (const k of keys) {
    if (k === ALL_CHECKS) available.filter((c) => c.group === "Checks").forEach(add);
    else add(byKey.get(k));
  }
  return out;
}

/** File name for an export: `invoices_<source>_<YYYY-MM-DD>.csv`. */
export const defaultFileName = (source: string, isoDate: string) => `invoices_${source}_${isoDate}.csv`;

/** A file name the browser will accept, ending in .csv. */
export function cleanFileName(name: string, fallback: string): string {
  const s = name.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_");
  if (!s) return fallback;
  return /\.csv$/i.test(s) ? s : `${s}.csv`;
}
