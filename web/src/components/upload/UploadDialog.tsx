"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { reasonMsg, say, viewOf, type DocRecord, type Split } from "@/lib/dataset";
import { datasetActions } from "@/lib/dataset-store";
import { fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import { FX_EUR_CHF } from "@/lib/constants";
import { useT, type T } from "@/lib/i18n";

/**
 * Upload invoices (Upload.dc.html), as a dialog over the inbox. Each file is posted to
 * POST /api/invoices, stored on this machine and read there with the local model; the stages
 * stream back, so every file shows where it is. The batch lives outside React, so closing the
 * dialog does not stop it, and reopening shows it again.
 */

/* ---------- the batch, outside React ---------- */

type Stage = "queued" | "uploading" | "read" | "extract" | "check" | "done" | "error";
interface Item {
  key: string;
  file: File;
  stage: Stage;
  t0: number;
  secs: number | null;
  record: DocRecord | null;
  split: Split | null;
  duplicate: boolean;
  error: string | null;
  /** The step it stopped on, when it failed. */
  failedAt: number;
}
interface UploadState {
  open: boolean;
  items: Item[];
}

let ui: UploadState = { open: false, items: [] };
const listeners = new Set<() => void>();
const emit = (next: Partial<UploadState>) => {
  ui = { ...ui, ...next };
  listeners.forEach((l) => l());
};
const patch = (key: string, p: Partial<Item>) => emit({ items: ui.items.map((x) => (x.key === key ? { ...x, ...p } : x)) });
let seq = 0;
let running = false;

const MAX_MB = 20;
const OK_TYPE = /\.(pdf|png|jpe?g)$/i;

async function uploadOne(it: Item) {
  patch(it.key, { stage: "uploading", t0: performance.now(), error: null });
  const fail = (error: string) => {
    const cur = ui.items.find((x) => x.key === it.key)?.stage ?? "uploading";
    patch(it.key, { stage: "error", error, failedAt: DONE_STEPS[cur] });
  };
  if (it.file.size > MAX_MB * 1024 * 1024) return fail("The file is larger than 20 MB.");
  if (!OK_TYPE.test(it.file.name) && !/^(application\/pdf|image\/(png|jpeg))$/.test(it.file.type)) return fail("Not a PDF, PNG or JPG file.");
  const body = new FormData();
  body.append("file", it.file, it.file.name);
  try {
    const res = await fetch("/api/invoices", { method: "POST", body, headers: { Accept: "application/x-ndjson" } });
    if (!res.ok || !res.body) return fail(`The server answered ${res.status}.`);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line) as { stage?: string; result?: { ok: boolean; record?: DocRecord; split?: Split; duplicate?: boolean; error?: string } };
        if (msg.stage === "read" || msg.stage === "extract" || msg.stage === "check") patch(it.key, { stage: msg.stage });
        else if (msg.stage === "saved") patch(it.key, { stage: "read" });
        const r = msg.result;
        if (!r) continue;
        if (!r.ok || !r.record) return fail(r.error || "The file could not be read.");
        if (r.split === "upload") datasetActions.addUploads([r.record], !r.duplicate);
        patch(it.key, {
          stage: "done",
          record: r.record,
          split: r.split ?? "upload",
          duplicate: !!r.duplicate,
          secs: r.duplicate ? null : (r.record.uploaded?.seconds ?? (performance.now() - it.t0) / 1000),
        });
        return;
      }
    }
    fail("The server stopped before the file was read.");
  } catch {
    fail("Can’t reach the app’s server. Is it still running?");
  }
}

/** One file at a time: the local model reads one invoice at a time anyway. */
async function pump() {
  if (running) return;
  running = true;
  try {
    for (let next = ui.items.find((x) => x.stage === "queued"); next; next = ui.items.find((x) => x.stage === "queued")) await uploadOne(next);
  } finally {
    running = false;
  }
}

function addFiles(files: File[]) {
  if (!files.length) return;
  const now = performance.now();
  const items = files.map((file): Item => ({ key: `u${++seq}`, file, stage: "queued", t0: now, secs: null, record: null, split: null, duplicate: false, error: null, failedAt: 0 }));
  emit({ items: [...ui.items, ...items] });
  void pump();
}

/** Opens the upload dialog; files dropped somewhere else (the inbox) start uploading at once. */
export function openUpload(files: File[] = []) {
  emit({ open: true });
  addFiles(files);
}

/** For a button: `const open = useOpenUpload(); <button onClick={() => open()}>`. */
export const useOpenUpload = () => openUpload;

function useUpload(): UploadState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => ui,
    () => ui,
  );
}

/* ---------- the dialog ---------- */

const STEPS = ["Uploaded", "Read", "Extracted", "Checked against DB", "Decision"] as const;
const ACTIVE = ["Uploading…", "Reading the pages…", "Extracting fields with the local model…", "Checking vendor master, blacklist and past payments…", "Deciding…"] as const;
/** Completed steps for a stage. */
const DONE_STEPS: Record<Stage, number> = { queued: 0, uploading: 0, read: 1, extract: 2, check: 3, done: 5, error: 0 };
const READ_AS = { text: "read from the PDF’s text", ocr: "read with local OCR", vision: "read by the local vision model", none: "fields left empty" } as const;

const PILL_P = "btn-p inline-flex items-center gap-2 rounded-lg border-0 bg-ink font-medium text-white";
const PILL_S = "btn-s rounded-lg border border-[#d4d4d4] bg-surface font-medium text-body";
const CHIP = "inline-flex items-center gap-[5px] whitespace-nowrap rounded-lg px-2.5 py-[3px] text-[12px] leading-4 font-medium";

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const isImage = (f: File) => /\.(png|jpe?g)$/i.test(f.name) || f.type.startsWith("image/");

function UpIcon({ size = 16 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 15V3" />
      <path d="m7 8 5-5 5 5" />
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    </svg>
  );
}

export function UploadDialog() {
  const t = useT();
  const { open, items } = useUpload();
  const input = useRef<HTMLInputElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [drag, setDrag] = useState(false);
  useEffect(() => {
    if (open) close.current?.focus();
  }, [open]);
  if (!open) return null;

  const onClose = () => emit({ open: false });
  const reset = () => emit({ items: ui.items.filter((x) => x.stage !== "done" && x.stage !== "error") });
  const finished = items.filter((x) => x.stage === "done" || x.stage === "error").length;
  // A file that failed is finished too, so the bar fills once every file is settled.
  const pct = items.length ? Math.round((items.reduce((a, x) => a + (x.stage === "error" ? 5 : DONE_STEPS[x.stage]), 0) / (items.length * 5)) * 100) : 0;
  const isDone = items.length > 0 && finished === items.length;
  const done = items.filter((x) => x.stage === "done" && x.record);
  const decOf = (x: Item) => (x.record ? viewOf(x.record, x.split ?? "upload").decision : null);
  const nPay = done.filter((x) => decOf(x) === "pay").length;
  const nNot = done.filter((x) => decOf(x) === "not_pay").length;
  const nErr = items.filter((x) => x.stage === "error").length;
  const chf = done.reduce((a, x) => {
    const m = x.record!.model;
    return a + (m.total ?? 0) * (m.currency === "EUR" ? FX_EUR_CHF : 1);
  }, 0);
  const anyEur = done.some((x) => x.record!.model.currency === "EUR");
  const compact = items.length > 0;

  return (
    <>
      <div onClick={onClose} className="fixed inset-0 z-40 bg-[rgba(23,23,23,0.48)]" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="up-t"
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
        className="fixed top-1/2 left-1/2 z-41 box-border max-h-[calc(100vh-48px)] w-[calc(100%-32px)] max-w-[1120px] -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-lg border border-[rgba(23,23,23,0.10)] bg-page p-6 shadow-[0_16px_48px_rgba(23,23,23,0.24)] transition-[opacity,margin] duration-240 ease-out-soft starting:mt-2 starting:opacity-0 motion-reduce:transition-none max-[720px]:p-4"
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="up-t" className="m-0 text-[24px] leading-8 font-medium text-ink">
              {t("Upload invoices")}
            </h2>
            <p className="m-0 mt-1 max-w-[680px] text-muted">
              {t("Each file is read on this computer, checked against your company records and gets a recommendation: Pay or Don’t pay. Usually under a minute per file.")}
            </p>
          </div>
          <button ref={close} type="button" onClick={onClose} aria-label={t("Close")} className="inline-flex size-9 flex-none items-center justify-center rounded-lg border-0 bg-transparent text-muted hover:bg-hover hover:text-ink">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex flex-wrap items-start gap-6">
          <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
            <section
              aria-labelledby="dz-title"
              onDragOver={(e) => {
                e.preventDefault();
                if (!drag) setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                addFiles([...e.dataTransfer.files]);
              }}
              className={`relative border transition-colors duration-150 ease-out-soft motion-reduce:transition-none-[1.5px] border-dashed focus-within:border-ink ${drag ? "border-ink bg-hover" : "border-[#d4d4d4] bg-surface"}`}
            >
              <div className={`text-center ${compact ? "px-6 py-6" : "px-6 py-14 max-[720px]:px-4 max-[720px]:py-7"}`}>
                <h3 id="dz-title" className="m-0 text-[20px] leading-7 font-medium text-ink">
                  {drag ? t("Drop to upload") : compact ? t("Add more invoices") : t("Drop invoices here")}
                </h3>
                <p className="m-0 mt-1.5 text-muted">{t("PDF, PNG or JPG · up to 20 MB each · German, French, Italian or English")}</p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <button type="button" onClick={() => input.current?.click()} className={`${PILL_P} min-h-11 px-[22px] text-[15px]`}>
                    <UpIcon />
                    {t("Choose files")}
                  </button>
                </div>
                <label htmlFor="file-in" className="sr-only">
                  {t("Choose invoice files from this computer")}
                </label>
                <input
                  ref={input}
                  id="file-in"
                  className="sr-only"
                  type="file"
                  multiple
                  accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                  onChange={(e) => {
                    addFiles([...(e.target.files ?? [])]);
                    e.target.value = "";
                  }}
                />
              </div>
            </section>

            {items.length > 0 ? (
              <section aria-labelledby="batch-title" className="rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 px-5 pt-4 pb-3">
                  <h3 id="batch-title" className="m-0 text-[16px] leading-6 font-medium text-ink">
                    {t("This batch")}
                  </h3>
                  <span role="status" aria-live="polite" className="num text-[13px] text-muted">
                    {t("{n} of {total} files processed", { n: finished, total: items.length })}
                  </span>
                </div>
                <div role="progressbar" aria-label={t("Batch progress")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="mx-5 h-[3px] bg-hover">
                  <div className="h-[3px] bg-ink transition-[width] duration-300 ease-out-soft motion-reduce:transition-none" style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-2">
                  {items.map((x) => (
                    <FileRow key={x.key} x={x} t={t} onClose={onClose} />
                  ))}
                </div>

                {isDone && (
                  <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-t border-[rgba(23,23,23,0.10)] bg-page p-5 transition-[opacity,translate] duration-360 ease-out-soft starting:translate-y-1.5 starting:opacity-0 motion-reduce:transition-none">
                    <div className="min-w-0 flex-[1_1_360px]">
                      <h4 className="m-0 text-[16px] leading-6 font-medium text-ink">
                        {nErr
                          ? t("{n} of {total} files have a recommendation. {err} couldn’t be read.", { n: done.length, total: items.length, err: nErr })
                          : items.length === 1
                            ? t("The file has a recommendation.")
                            : t("All {n} files have a recommendation.", { n: items.length })}
                      </h4>
                      <dl className="m-0 mt-2.5 flex flex-wrap gap-x-6 gap-y-2">
                        {(
                          [
                            ["Pay", nPay, "#166534"],
                            ["Don’t pay", nNot, "#b42318"],
                            ["Couldn’t read", nErr, "#525252"],
                          ] as const
                        ).map(([label, n, c]) => (
                          <div key={label} className="flex items-center gap-2">
                            <span aria-hidden="true" className="size-2 rounded" style={{ background: c }} />
                            <dt className="text-muted">{t(label)}</dt>
                            <dd className="num m-0 font-medium text-ink">{n}</dd>
                          </div>
                        ))}
                      </dl>
                      <p className="num m-0 mt-2.5 text-[13px] text-muted">
                        {t(anyEur ? "CHF {amount} in this batch (EUR converted at 0.94)." : "CHF {amount} in this batch.", { amount: fmt(chf) })}{" "}
                        {t("Recommendations wait in the inbox until someone releases or blocks them.")}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <button type="button" onClick={reset} className={`${PILL_S} min-h-11 px-5 text-[15px]`}>
                        {t("Upload more")}
                      </button>
                      <button type="button" onClick={onClose} className={`${PILL_P} min-h-11 px-[22px] text-[15px]`}>
                        {t("Go to inbox")}
                        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 12h14" />
                          <path d="m12 5 7 7-7 7" />
                        </svg>
                      </button>
                    </div>
                  </div>
                )}
              </section>
            ) : (
              <p className="m-0 text-[13px] text-muted">
                {t("Files you add show up here with each step: upload, reading the pages, field extraction, checks against your records and the decision.")}
              </p>
            )}
          </div>

          <aside className="flex max-w-[420px] min-w-0 flex-[1_1_300px] flex-col gap-4 max-[720px]:max-w-none">
            <section aria-labelledby="priv-title" className="rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface p-5">
              <h3 id="priv-title" className="m-0 mb-3 text-[16px] leading-6 font-medium text-ink">
                {t("What happens to your files")}
              </h3>
              <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
                <Point title={t("Processed on this computer")} d="M3 4h18v7H3zM3 13h18v7H3zM7 7.5h.01M7 16.5h.01">
                  {t("Text layer, OCR and a local model (Ollama) read the invoice. No GPU server, no cloud.")}
                </Point>
                <Point title={t("Nothing leaves the machine")} d="M4 11h16v10H4zM8 11V7a4 4 0 0 1 8 0v4">
                  {t("No calls to external or closed AI services while files are processed.")}
                </Point>
                <Point title={t("Originals kept unchanged")} d="M21 8v13H3V8M1 3h22v5H1zM10 12h4">
                  {t("Stored as uploaded in the repo’s data/uploads folder, next to the pages and what was read.")}
                </Point>
                <Point title={t("Every step is logged")} d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01">
                  {t("Who uploaded and how it was read. See the")}{" "}
                  <Link className="lnk font-medium text-ink no-underline" href={routes.audit} onClick={onClose}>
                    {t("audit log")}
                  </Link>
                  .
                </Point>
              </ul>
            </section>
            <section aria-labelledby="tips-title" className="rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface p-5">
              <h3 id="tips-title" className="m-0 mb-2 text-[16px] leading-6 font-medium text-ink">
                {t("Get the best read")}
              </h3>
              <ul className="m-0 flex flex-col gap-1.5 pl-[18px] text-[13px] text-body">
                <li>{t("The supplier’s original PDF reads best.")}</li>
                <li>{t("Photos: page flat, in daylight, all four corners in frame.")}</li>
                <li>{t("One invoice per file. Multi-page invoices are fine.")}</li>
                <li>{t("Check what was read on the invoice page before you release it.")}</li>
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </>
  );
}

function Point({ title, d, children }: { title: string; d: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#171717" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
        <path d={d} />
      </svg>
      <div>
        <div className="font-medium text-ink">{title}</div>
        <div className="text-[13px] text-muted">{children}</div>
      </div>
    </li>
  );
}

function FileRow({ x, t, onClose }: { x: Item; t: T; onClose: () => void }) {
  const err = x.stage === "error";
  const steps = err ? x.failedAt : DONE_STEPS[x.stage];
  const done = x.stage === "done" && !!x.record;
  const busy = !done && !err;
  const waiting = x.stage === "queued";
  const rec = x.record;
  const v = rec ? viewOf(rec, x.split ?? "upload") : null;
  const info = rec?.uploaded;
  const empty = done && !x.duplicate && info?.method === "none";
  const kind = x.file.name.toLowerCase().endsWith(".pdf") ? "PDF" : isImage(x.file) ? t("Photo") : t("File");
  const pages = rec ? (rec.pages === 1 ? t("1 page") : t("{n} pages", { n: rec.pages })) : null;
  const vendor = v?.flat.name ?? t("No vendor name");
  const where = x.split === "train" ? t("Already in the train set") : x.split === "test" ? t("Already in the test set") : t("Already in the inbox");

  let status: string;
  let statusCls = "text-body";
  if (waiting) {
    status = t("Queued");
    statusCls = "text-muted";
  } else if (err) {
    status = t("Couldn’t read this file");
    statusCls = "text-stop";
  } else if (done && x.duplicate) {
    status = where;
    statusCls = "text-muted";
  } else if (done) {
    status = [x.secs != null ? t("Done in {s} s", { s: x.secs.toFixed(1) }) : t("Done"), info ? t(READ_AS[info.method]) : null].filter(Boolean).join(" · ");
    statusCls = "text-muted";
  } else status = t(ACTIVE[steps]);

  const [dec, decLabel, decCls] = v?.decision === "pay" ? (["pay", "Pay", "text-pay bg-pay-bg"] as const) : (["not_pay", "Don’t pay", "text-stop bg-stop-bg"] as const);

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-[rgba(23,23,23,0.10)] px-5 py-4 transition-[opacity,translate] duration-360 ease-out-soft starting:translate-y-1.5 starting:opacity-0 motion-reduce:transition-none">
      <div className="flex min-w-0 flex-[1_1_240px] items-start gap-3">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
          {isImage(x.file) ? (
            <>
              <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
              <circle cx="12" cy="13" r="3" />
            </>
          ) : (
            <>
              <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
              <path d="M14 2v4a2 2 0 0 0 2 2h4" />
            </>
          )}
        </svg>
        <div className="min-w-0">
          <div className="mono text-[13px] [overflow-wrap:anywhere] text-ink">{x.file.name}</div>
          <div className="text-[12px] text-muted">{[kind, kb(x.file.size), pages].filter(Boolean).join(" · ")}</div>
        </div>
      </div>

      <div className="min-w-0 flex-[3_1_380px]">
        <div className={`text-[13px] leading-5 ${statusCls}`}>{status}</div>
        <ol aria-label={t("Steps for {file}", { file: x.file.name })} className="m-0 mt-1.5 grid list-none grid-cols-5 gap-1 p-0">
          {STEPS.map((label, i) => {
            const isDone = i < steps;
            const isActive = i === steps && busy && !waiting;
            const isErr = err && i === steps;
            return (
              <li key={label} aria-label={`${t(label)}: ${isErr ? t("failed") : isDone ? t("done") : isActive ? t("in progress") : t("not started")}`}>
                <div
                  className={`h-1 ${isActive ? "animate-pulse motion-reduce:animate-none" : ""}`}
                  style={{ background: isErr ? "#b42318" : isDone || isActive ? "#171717" : "#f4f4f5" }}
                />
                <div className={`mt-1.5 text-[12px] leading-4 max-[720px]:hidden ${isErr ? "font-medium text-stop" : isActive ? "font-medium text-body" : isDone ? "text-body" : "text-muted"}`}>{t(label)}</div>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="flex min-w-0 flex-[1_1_240px] flex-wrap items-center justify-end gap-x-3 gap-y-2">
        {done && rec && (
          <>
            {x.duplicate ? (
              <span className={`${CHIP} bg-hover text-body`}>{t("Duplicate")}</span>
            ) : (
              <span className={`${CHIP} ${decCls}`}>
                {dec === "pay" ? (
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                ) : (
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <path d="m5.7 5.7 12.6 12.6" />
                  </svg>
                )}
                {t(decLabel)}
              </span>
            )}
            {v?.flat.total != null && (
              <span className="num text-[13px] whitespace-nowrap text-ink">
                {v.flat.currency ?? "CHF"} {fmt(Number(v.flat.total))}
              </span>
            )}
            <Link
              href={routes.invoice(rec.id)}
              onClick={onClose}
              aria-label={t("Open {vendor} invoice", { vendor })}
              className={`${PILL_S} box-border inline-flex min-h-9 items-center px-3.5 text-[13px] no-underline`}
            >
              {t("Open")}
            </Link>
          </>
        )}
        {err && (
          <>
            <button
              type="button"
              onClick={() => {
                patch(x.key, { stage: "queued", error: null });
                void pump();
              }}
              aria-label={t("Retry {file}", { file: x.file.name })}
              className={`${PILL_P} min-h-9 px-3.5 text-[13px]`}
            >
              {t("Retry")}
            </button>
            <button type="button" onClick={() => emit({ items: ui.items.filter((y) => y.key !== x.key) })} aria-label={t("Remove {file}", { file: x.file.name })} className={`${PILL_S} min-h-9 px-3.5 text-[13px]`}>
              {t("Remove")}
            </button>
          </>
        )}
        {busy && <span className="text-[12px] text-muted">{waiting ? t("Waiting") : t("Step {n} of 5", { n: Math.min(5, steps + 1) })}</span>}
      </div>

      {err && (
        <div role="alert" className="flex flex-[1_1_100%] items-start gap-2 bg-stop-bg px-3 py-2.5 text-[13px] text-body">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#b42318" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7.5v5" />
            <path d="M12 16.5h.01" />
          </svg>
          <span>{t(x.error ?? "The file could not be read.")}</span>
        </div>
      )}
      {empty && (
        <div role="note" className="flex flex-[1_1_100%] items-start gap-2 bg-review-bg px-3 py-2.5 text-[13px] text-body">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9a3412" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
            <path d="M12 9v4" />
            <path d="M12 17h.01" />
            <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
          </svg>
          <span>{t("The local model isn’t reachable. Fields left empty — fill them in on the invoice page.")}</span>
        </div>
      )}
      {done && v && !empty && (
        <div className="flex-[1_1_100%] pl-8 text-[13px] text-body">
          {vendor} · {say(reasonMsg(v), t)}
        </div>
      )}
    </div>
  );
}
