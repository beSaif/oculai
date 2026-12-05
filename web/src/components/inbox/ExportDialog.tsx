"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { TODAY } from "@/lib/constants";
import { findDoc, viewOf, type DocRow } from "@/lib/dataset";
import type { DatasetState } from "@/lib/dataset-store";
import {
  BUILTIN_PRESETS,
  COLUMN_GROUPS,
  DEFAULT_OPTIONS,
  cleanFileName,
  columnsFor,
  csvLines,
  defaultFileName,
  optionsError,
  resolveColumns,
  toCsv,
  type ColumnGroup,
  type CsvOptions,
  type DateFormat,
  type DecimalSep,
  type Delimiter,
  type ExportChoice,
  type ExportItem,
  type ExportPreset,
} from "@/lib/export-csv";
import { useT } from "@/lib/i18n";
import { Download } from "./icons";
import { RISE } from "./InboxOverlays";

export type ExportScope = "selected" | "view" | "all";

/* ---------- saved presets and the last choice (browser storage) ---------- */

const STORE = "ap.exportPresets";

interface Stored {
  presets: ExportPreset[];
  last?: ExportChoice & { preset: string };
}

function load(): Stored {
  try {
    const raw = window.localStorage.getItem(STORE);
    const s = raw ? (JSON.parse(raw) as Partial<Stored>) : {};
    const okChoice = (c: unknown): c is ExportChoice =>
      !!c && typeof c === "object" && Array.isArray((c as ExportChoice).columns) && !!(c as ExportChoice).opts;
    return {
      presets: Array.isArray(s.presets) ? s.presets.filter((p) => okChoice(p) && typeof p.id === "string" && typeof p.name === "string") : [],
      last: okChoice(s.last) ? { ...s.last, opts: { ...DEFAULT_OPTIONS, ...s.last.opts } } : undefined,
    };
  } catch {
    return { presets: [] };
  }
}

function save(s: Stored) {
  try {
    window.localStorage.setItem(STORE, JSON.stringify(s));
  } catch {
    /* storage blocked: the choice lasts for this visit */
  }
}

function download(text: string, file: string) {
  try {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    a.download = file;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch {
    // Download blocked: the toast still confirms the export.
  }
}

/* ---------- styles ---------- */

const BTN_S = "btn-s min-h-11 rounded-lg border border-[#d4d4d4] bg-surface px-5 text-sm font-medium text-body";
const BTN_P = "btn-p inline-flex min-h-11 items-center gap-2 rounded-lg border-0 bg-ink px-5 text-sm font-medium text-white";
const BTN_P_OFF = "inline-flex min-h-11 cursor-not-allowed items-center gap-2 rounded-lg border border-[#C9D1DE] bg-page px-5 text-sm font-medium text-muted";
const FIELD = "box-border h-9 w-full rounded-lg border border-[#d4d4d4] bg-surface px-3 text-sm text-ink";
const LABEL = "mb-1 block text-[13px] leading-5 font-medium text-body";
const H3 = "m-0 mb-2 text-sm leading-5 font-medium text-ink";
const LINK = "border-0 bg-transparent p-0 text-[13px] font-medium text-muted hover:text-ink hover:underline";
const BOX = "size-4 flex-none accent-[#171717]";

const DELIMS: ReadonlyArray<readonly [Delimiter, string]> = [
  [";", "Semicolon ( ; )"],
  [",", "Comma ( , )"],
  ["\t", "Tab"],
];

type Props = {
  /** Every invoice of the data set, the rows shown now (tab and search), and the selected ones. */
  all: DocRow[];
  shown: DocRow[];
  selected: DocRow[];
  ds: DatasetState;
  /** Label of the current tab, already translated. */
  tabLabel: string;
  search: string;
  onCancel: () => void;
  onExported: (rows: number, file: string) => void;
};

/** "Export CSV": scope, preset, columns, format, file name and a preview of the first lines. */
export function ExportDialog({ all, shown, selected, ds, tabLabel, search, onCancel, onExported }: Props) {
  const t = useT();
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => cancel.current?.focus(), []);

  // One full view per invoice; rows without a record (nothing to read fields from) are left out.
  const byId = useMemo(() => {
    const m = new Map<string, ExportItem>();
    for (const row of all) {
      const doc = findDoc(row.id);
      if (doc) m.set(row.id, { row, view: viewOf(doc.rec, doc.split, ds.edits[row.id], ds.policy) });
    }
    return m;
  }, [all, ds.edits, ds.policy]);
  const itemsOf = (rows: DocRow[]) => rows.flatMap((r) => byId.get(r.id) ?? []);
  const scopes: Record<ExportScope, ExportItem[]> = {
    selected: itemsOf(selected),
    view: itemsOf(shown),
    all: [...byId.values()],
  };
  const columns = useMemo(() => columnsFor([...byId.values()]), [byId]);

  const [stored, setStored] = useState<Stored>(load);
  const presets = [...BUILTIN_PRESETS, ...stored.presets];
  const first = stored.last ?? { ...BUILTIN_PRESETS[0], preset: BUILTIN_PRESETS[0].id };

  const [scope, setScope] = useState<ExportScope>(selected.length ? "selected" : "view");
  const [presetId, setPresetId] = useState<string>(first.preset);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(resolveColumns(first.columns, columns).map((c) => c.key)));
  const [opts, setOpts] = useState<CsvOptions>({ ...DEFAULT_OPTIONS, ...first.opts });
  const fallbackName = defaultFileName(ds.source, TODAY);
  const [fileName, setFileName] = useState(fallbackName);
  const [presetName, setPresetName] = useState("");

  const applyPreset = (id: string) => {
    const p = presets.find((x) => x.id === id);
    setPresetId(id);
    if (!p) return;
    setPicked(new Set(resolveColumns(p.columns, columns).map((c) => c.key)));
    setOpts({ ...DEFAULT_OPTIONS, ...p.opts });
  };
  const custom = () => setPresetId("");
  const setOpt = <K extends keyof CsvOptions>(k: K, v: CsvOptions[K]) => {
    setOpts((o) => ({ ...o, [k]: v }));
    custom();
  };
  const toggle = (keys: string[], on: boolean) => {
    setPicked((s) => {
      const n = new Set(s);
      keys.forEach((k) => (on ? n.add(k) : n.delete(k)));
      return n;
    });
    custom();
  };

  // Columns in the preset's order (a Set keeps insertion order); a column ticked later goes last.
  const chosen = resolveColumns([...picked], columns);
  const items = scopes[scope];
  const err = optionsError(opts);
  const preview = err || !chosen.length ? [] : csvLines(items.slice(0, opts.header ? 2 : 3), chosen, opts);
  const canExport = !err && chosen.length > 0 && items.length > 0;
  const preset = presets.find((p) => p.id === presetId);

  const choice = (): ExportChoice => ({ columns: chosen.map((c) => c.key), opts });

  const saveAs = () => {
    const name = presetName.trim();
    if (!name) return;
    const existing = stored.presets.find((p) => p.name.toLowerCase() === name.toLowerCase());
    const p: ExportPreset = { id: existing?.id ?? `user:${name.toLowerCase()}`, name, ...choice() };
    const next = { ...stored, presets: existing ? stored.presets.map((x) => (x.id === p.id ? p : x)) : [...stored.presets, p] };
    setStored(next);
    save(next);
    setPresetId(p.id);
    setPresetName("");
  };
  const remove = (id: string) => {
    const next = { ...stored, presets: stored.presets.filter((p) => p.id !== id) };
    setStored(next);
    save(next);
    setPresetId("");
  };

  const doExport = () => {
    if (!canExport) return;
    const file = cleanFileName(fileName, fallbackName);
    download(toCsv(items, chosen, opts), file);
    save({ ...stored, last: { preset: presetId, ...choice() } });
    onExported(items.length, file);
  };

  const scopeOpts: ReadonlyArray<readonly [ExportScope, string, number]> = [
    ["selected", t("Selected rows"), scopes.selected.length],
    ["view", search ? t("Current view · {tab} · “{q}”", { tab: tabLabel, q: search }) : t("Current view · {tab}", { tab: tabLabel }), scopes.view.length],
    ["all", t("All invoices in the data set"), scopes.all.length],
  ];

  return (
    <>
      <div onClick={onCancel} className="fixed inset-0 z-40 bg-[rgba(23,23,23,0.48)]" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="exp-t"
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
        }}
        className={`${RISE} starting:mt-2 fixed top-1/2 left-1/2 z-41 box-border flex max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-[760px] -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface shadow-[0_16px_48px_rgba(23,23,23,0.24)]`}
      >
        <div className="px-6 pt-6 pb-4">
          <h2 id="exp-t" className="m-0 text-xl leading-7 font-medium text-ink">
            {t("Export CSV")}
          </h2>
          <p className="m-0 mt-1 text-sm leading-[22px] text-muted">
            {t("Pick the invoices, the columns and the format your accounting tool expects.")}
          </p>
        </div>

        <div className="flex min-h-0 flex-col gap-6 overflow-y-auto border-y border-[rgba(23,23,23,0.10)] px-6 py-5">
          {/* Scope */}
          <fieldset className="m-0 border-0 p-0">
            <legend className={H3}>{t("Invoices")}</legend>
            <div className="flex flex-col gap-1">
              {scopeOpts.map(([k, label, n]) => (
                <label
                  key={k}
                  className={`flex min-h-9 items-center gap-2.5 text-sm ${n ? "cursor-pointer text-body" : "cursor-not-allowed text-subtle"}`}
                >
                  <input type="radio" name="exp-scope" checked={scope === k} disabled={!n} onChange={() => setScope(k)} className={BOX} />
                  <span className="min-w-0 flex-1 truncate">{label}</span>
                  <span className="num text-[13px] text-muted">{n === 1 ? t("1 row") : t("{n} rows", { n })}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {/* Preset */}
          <div>
            <label htmlFor="exp-preset" className={H3 + " block"}>
              {t("Preset")}
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <select id="exp-preset" value={presetId} onChange={(e) => applyPreset(e.target.value)} className={`${FIELD} max-w-[320px]`}>
                {!preset && <option value="">{t("Custom")}</option>}
                <optgroup label={t("Built in")}>
                  {BUILTIN_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {t(p.name)}
                    </option>
                  ))}
                </optgroup>
                {stored.presets.length > 0 && (
                  <optgroup label={t("Saved")}>
                    {stored.presets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              {preset && !preset.builtin && (
                <button type="button" onClick={() => remove(preset.id)} className={LINK}>
                  {t("Delete preset")}
                </button>
              )}
            </div>
            <p className="m-0 mt-1.5 text-[13px] leading-5 text-muted">
              {preset?.note ? t(preset.note) : preset ? t("Saved preset") : t("Your own selection. Save it below to use it again.")}
            </p>
          </div>

          {/* Columns */}
          <div>
            <div className="mb-2 flex items-baseline justify-between gap-4">
              <h3 className="m-0 text-sm leading-5 font-medium text-ink">{t("Columns")}</h3>
              <span className="num text-[13px] text-muted">{t("{n} of {m}", { n: chosen.length, m: columns.length })}</span>
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-x-6 gap-y-4">
              {COLUMN_GROUPS.map((g: ColumnGroup) => {
                const cols = columns.filter((c) => c.group === g);
                if (!cols.length) return null;
                const keys = cols.map((c) => c.key);
                return (
                  <fieldset key={g} className="m-0 min-w-0 border-0 p-0">
                    <legend className="mb-1 flex w-full items-center gap-3 text-[13px] leading-5 font-medium text-body">
                      <span className="flex-1">{t(g)}</span>
                      <button type="button" onClick={() => toggle(keys, true)} className={LINK}>
                        {t("All")}
                      </button>
                      <button type="button" onClick={() => toggle(keys, false)} className={LINK}>
                        {t("None")}
                      </button>
                    </legend>
                    {cols.map((c) => (
                      <label key={c.key} className="flex min-h-7 cursor-pointer items-center gap-2 text-sm text-body" title={c.header}>
                        <input type="checkbox" checked={picked.has(c.key)} onChange={(e) => toggle([c.key], e.target.checked)} className={BOX} />
                        <span className="min-w-0 truncate">{t(c.label)}</span>
                      </label>
                    ))}
                  </fieldset>
                );
              })}
            </div>
          </div>

          {/* Format */}
          <div>
            <h3 className={H3}>{t("Format")}</h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
              <div>
                <label htmlFor="exp-delim" className={LABEL}>
                  {t("Delimiter")}
                </label>
                <select id="exp-delim" value={opts.delimiter} onChange={(e) => setOpt("delimiter", e.target.value as Delimiter)} className={FIELD}>
                  {DELIMS.map(([v, l]) => (
                    <option key={l} value={v}>
                      {t(l)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="exp-date" className={LABEL}>
                  {t("Dates")}
                </label>
                <select id="exp-date" value={opts.dateFormat} onChange={(e) => setOpt("dateFormat", e.target.value as DateFormat)} className={FIELD}>
                  <option value="iso">2026-12-04 (ISO)</option>
                  <option value="swiss">04.12.2026 ({t("Swiss")})</option>
                </select>
              </div>
              <div>
                <label htmlFor="exp-dec" className={LABEL}>
                  {t("Decimals")}
                </label>
                <select id="exp-dec" value={opts.decimal} onChange={(e) => setOpt("decimal", e.target.value as DecimalSep)} className={FIELD}>
                  <option value=".">1234.50</option>
                  <option value=",">1234,50</option>
                </select>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
              <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-body">
                <input type="checkbox" checked={opts.header} onChange={(e) => setOpt("header", e.target.checked)} className={BOX} />
                {t("Header row")}
              </label>
              <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-body">
                <input type="checkbox" checked={opts.bom} onChange={(e) => setOpt("bom", e.target.checked)} className={BOX} />
                {t("UTF-8 BOM, for Excel")}
              </label>
            </div>
            {err && (
              <p role="alert" className="m-0 mt-1 text-[13px] leading-5 text-stop">
                {t(err)}
              </p>
            )}
          </div>

          {/* File name and preview */}
          <div>
            <label htmlFor="exp-file" className={H3 + " block"}>
              {t("File name")}
            </label>
            <input
              id="exp-file"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              spellCheck={false}
              autoComplete="off"
              className={`${FIELD} mono max-w-[420px]`}
            />
          </div>

          <div>
            <h3 className={H3}>{t("Preview")}</h3>
            <pre
              aria-label={t("First lines of the file")}
              className="mono m-0 overflow-x-auto rounded-lg border border-[rgba(23,23,23,0.10)] bg-page p-3 text-xs leading-[18px] whitespace-pre text-body"
            >
              {preview.length ? preview.join("\n") : chosen.length ? t("No rows in this scope.") : t("Pick at least one column.")}
            </pre>
          </div>

          {/* Save as preset */}
          <div>
            <label htmlFor="exp-save" className={H3 + " block"}>
              {t("Save as preset")}
            </label>
            <div className="flex flex-wrap gap-3">
              <input
                id="exp-save"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveAs();
                }}
                placeholder={t("Name, for example Abacus import")}
                autoComplete="off"
                maxLength={60}
                className={`${FIELD} max-w-[320px] flex-1`}
              />
              <button
                type="button"
                onClick={saveAs}
                disabled={!presetName.trim() || !chosen.length}
                className="btn-s min-h-9 rounded-lg border border-[#d4d4d4] bg-surface px-4 text-sm font-medium text-body disabled:cursor-not-allowed disabled:text-subtle"
              >
                {t("Save")}
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 px-6 py-4">
          <button ref={cancel} type="button" onClick={onCancel} className={BTN_S}>
            {t("Cancel")}
          </button>
          <button type="button" onClick={doExport} disabled={!canExport} className={canExport ? BTN_P : BTN_P_OFF}>
            <Download />
            {items.length === 1 ? t("Export 1 row") : t("Export {n} rows", { n: items.length })}
          </button>
        </div>
      </div>
    </>
  );
}
