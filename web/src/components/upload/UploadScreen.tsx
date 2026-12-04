"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { DragEvent } from "react";
import { INVOICES, getInvoice } from "@/data/invoices";
import {
  ACTIVE_STEP_TEXT,
  AP_INBOX_EMAIL,
  FROZEN_TICK,
  SAMPLE_FILES,
  STEPS,
  TICK_MS,
  type SampleFile,
} from "@/data/upload";
import { FX_EUR_CHF } from "@/lib/constants";
import { chf, fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import type { Decision, Invoice } from "@/lib/types";
import { DecisionChip } from "./DecisionChip";
import { UploadAside } from "./UploadAside";
import m from "./motion.module.css";

/** The design's `view` tweak: normal | processing | error. `empty`/`loading` map onto it. */
export type UploadView = "normal" | "processing" | "error";

export function parseUploadView(v: string | null): UploadView {
  if (v === "processing" || v === "loading") return "processing";
  if (v === "error") return "error";
  return "normal";
}

type Phase = "idle" | "running" | "done";

interface State {
  phase: Phase;
  t: number;
  files: SampleFile[];
  drag: boolean;
  copied: boolean;
  folderOpen: boolean;
  folderPath: string;
  folderErr: boolean;
  folderWatching: boolean;
  svcRetrying: boolean;
  svcRecovered: boolean;
}

const INITIAL: State = {
  phase: "idle",
  t: 0,
  files: [],
  drag: false,
  copied: false,
  folderOpen: false,
  folderPath: "",
  folderErr: false,
  folderWatching: false,
  svcRetrying: false,
  svcRecovered: false,
};

const sample = (): SampleFile[] => SAMPLE_FILES.map((f) => ({ ...f }));

/** stage = number of completed steps (0..5). A file with failAt stops on that step with an error. */
function stageOf(f: SampleFile, t: number) {
  const p = t - f.at;
  if (p < 0) return { s: 0, waiting: true, err: false };
  const s = Math.min(5, Math.floor(p / 2));
  if (f.failAt != null && s > f.failAt) return { s: f.failAt, waiting: false, err: true };
  return { s, waiting: false, err: false };
}

function settled(files: SampleFile[], t: number): boolean {
  return files
    .filter((f) => !f.removed)
    .every((f) => {
      const g = stageOf(f, t);
      return g.err || g.s >= 5;
    });
}

const BTN_S =
  "btn-s border border-solid border-line-strong bg-white font-medium text-body";
const BTN_P = "btn-p border-0 bg-ink font-medium text-white";

export function UploadScreen({ view }: { view: UploadView }) {
  const [st, setSt] = useState<State>(INITIAL);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const svcTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const set = (patch: Partial<State>) => setSt((p) => ({ ...p, ...patch }));

  // The processing clock: one tick every 450 ms while the batch runs.
  useEffect(() => {
    if (st.phase !== "running") return;
    const id = setInterval(() => {
      setSt((p) => {
        if (p.phase !== "running") return p;
        const t = p.t + 1;
        return { ...p, t, phase: settled(p.files, t) ? "done" : "running" };
      });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [st.phase]);

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
      if (svcTimer.current) clearTimeout(svcTimer.current);
    },
    [],
  );

  const start = () => set({ phase: "running", t: 0, files: sample(), drag: false });

  // In the frozen "processing" view the batch lives only in render; actions on it start from that snapshot.
  const base = () => (st.phase !== "idle" ? { files: st.files, t: st.t } : { files: sample(), t: FROZEN_TICK });

  const live = st.phase !== "idle";
  const svcDown = view === "error" && !st.svcRecovered && !live;
  const frozen = view === "processing" && !live;
  let files = st.files;
  let t = st.t;
  if (frozen) {
    files = sample();
    t = FROZEN_TICK;
  }
  if (svcDown) {
    files = sample().map((f) => ({ ...f, at: 999 }));
    t = 0;
  }
  const visible = files.filter((f) => !f.removed);

  const rows = visible.map((f) => {
    const g = stageOf(f, t);
    const x = getInvoice(f.inv) as Invoice;
    const done = !g.err && g.s >= 5;
    const dec: Decision = f.retried ? "pay" : x.decision;
    const steps = STEPS.map((label, i) => {
      const isDone = i < g.s;
      const isActive = i === g.s && !g.err && !g.waiting && !done;
      const isErr = g.err && i === g.s;
      return {
        label,
        isDone,
        isActive,
        isErr,
        aria: label + ": " + (isErr ? "failed" : isDone ? "done" : isActive ? "in progress" : "not started"),
        bar: isErr ? "#b42318" : isDone || isActive ? "#171717" : "#f4f4f5",
        lbl: isErr ? "#b42318" : isDone || isActive ? "#262626" : "#525252",
      };
    });
    let statusText: string;
    let statusColor = "#262626";
    if (svcDown) {
      statusText = "Queued: waiting for the extraction service";
      statusColor = "#525252";
    } else if (g.waiting) {
      statusText = "Queued";
      statusColor = "#525252";
    } else if (g.err) {
      statusText = "Stopped at Read (OCR), page 2 of 2";
      statusColor = "#b42318";
    } else if (done) {
      statusText =
        "Done in " +
        (f.retried ? "4.9" : (3.6 + f.at * 0.2).toFixed(1)) +
        " s · lowest field confidence " +
        x.minConf.toFixed(2);
      statusColor = "#525252";
    } else statusText = ACTIVE_STEP_TEXT[g.s] + (g.s === 1 && f.pages > 1 ? " page 1 of " + f.pages : "");

    return {
      f,
      x,
      dec,
      steps,
      done,
      err: g.err,
      busy: !done && !g.err,
      busyLabel: g.waiting || svcDown ? "Waiting" : "Step " + (g.s + 1) + " of 5",
      statusText,
      statusColor,
      meta:
        f.kind + " · " + f.size + " · " + f.pages + (f.pages > 1 ? " pages" : " page") + (f.kind === "Photo" ? " · phone photo" : ""),
      reason: f.retried ? "Read with contrast correction. All 5 checks pass, matches PO line 3 of 12." : x.reason,
    };
  });

  const retry = (key: string) => {
    const b = base();
    set({
      t: b.t,
      phase: "running",
      files: b.files.map((y) => (y.key === key ? { ...y, at: b.t + 1, failAt: null, retried: true } : y)),
    });
  };
  const remove = (key: string) => {
    const b = base();
    const nf = b.files.map((y) => (y.key === key ? { ...y, removed: true } : y));
    if (!nf.some((y) => !y.removed)) {
      set({ phase: "idle", files: [], t: 0 });
      return;
    }
    set({ t: b.t, files: nf, phase: settled(nf, b.t) ? "done" : "running" });
  };

  const finished = rows.filter((r) => r.done || r.err).length;
  const pct = rows.length
    ? Math.round((rows.reduce((a, r) => a + r.steps.filter((s) => s.isDone).length, 0) / (rows.length * 5)) * 100)
    : 0;
  const isDone = live && st.phase === "done";
  const nPay = rows.filter((r) => r.done && r.dec === "pay").length;
  const nRev = rows.filter((r) => r.done && r.dec === "review").length;
  const nNot = rows.filter((r) => r.done && r.dec === "not_pay").length;
  const nErr = rows.filter((r) => r.err).length;
  const sumItems = [
    { label: "Pay", n: nPay, color: "#166534" },
    { label: "Needs review", n: nRev, color: "#9a3412" },
    { label: "Don't pay", n: nNot, color: "#b42318" },
    { label: "Couldn't read", n: nErr, color: "#525252" },
  ];
  const decided = nPay + nRev + nNot;
  const chfTotal = rows.filter((r) => r.done).reduce((a, r) => a + chf(r.x), 0);
  const anyEur = rows.some((r) => r.done && r.x.cur === "EUR");

  const openCount = INVOICES.filter((x) => x.status === "open").length;
  const drag = st.drag;
  const compact = rows.length > 0;
  const fErr = st.folderErr;

  const retrySvc = () => {
    set({ svcRetrying: true });
    svcTimer.current = setTimeout(() => {
      svcTimer.current = null;
      set({ svcRetrying: false, svcRecovered: true, phase: "running", t: 0, files: sample(), drag: false });
    }, 1200);
  };

  const copyEmail = () => {
    try {
      if (navigator.clipboard) navigator.clipboard.writeText(AP_INBOX_EMAIL).catch(() => {});
    } catch {
      /* clipboard unavailable */
    }
    if (copyTimer.current) clearTimeout(copyTimer.current);
    set({ copied: true });
    copyTimer.current = setTimeout(() => {
      copyTimer.current = null;
      set({ copied: false });
    }, 2000);
  };

  const watchFolder = () => {
    const v = st.folderPath.trim();
    if (!v) set({ folderErr: true, folderWatching: false });
    else set({ folderErr: false, folderWatching: true });
  };

  const folderMsg = fErr
    ? "Enter a folder path, for example \\\\fileserver\\scans\\ap"
    : st.folderWatching
      ? "Watching " + st.folderPath.trim() + ". New files are picked up every 5 minutes."
      : "The service account ap-service needs read access to this folder.";

  const onDragOver = (e: DragEvent) => {
    e.preventDefault();
    if (!st.drag) set({ drag: true });
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    start();
  };

  return (
    <main className="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 max-[720px]:px-4">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="m-0 text-2xl leading-8 font-medium text-ink">Upload invoices</h1>
        </div>
        <Link href={routes.inbox} className="lnk inline-flex min-h-9 items-center font-medium">
          Open inbox ({openCount} open)
        </Link>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
          {svcDown && (
            <div
              role="alert"
              className="flex flex-wrap items-start gap-x-4 gap-y-3 border border-[rgba(192,38,45,0.24)] bg-stop-bg px-5 py-4"
            >
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#b42318" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7.5v5" />
                <path d="M12 16.5h.01" />
              </svg>
              <div className="min-w-0 flex-[1_1_320px]">
                <div className="font-medium text-ink">Extraction service not responding</div>
                <p className="mt-0.5 mb-0 text-body">
                  The on-prem extraction service isn&apos;t responding. Your files are safe in the queue; we&apos;ll retry
                  automatically. Next attempt in 1 min.
                </p>
                <p className="mono mt-1.5 mb-0 text-xs text-muted">gpu-01.internal:8080 · timeout after 30 s · 09:41</p>
              </div>
              <button
                type="button"
                onClick={retrySvc}
                disabled={st.svcRetrying}
                className={`${BTN_S} min-h-9 flex-none rounded-lg px-4 text-sm disabled:cursor-not-allowed`}
              >
                {st.svcRetrying ? "Retrying…" : "Retry now"}
              </button>
            </div>
          )}

          <section
            aria-labelledby="dz-title"
            onDragOver={onDragOver}
            onDragLeave={() => set({ drag: false })}
            onDrop={onDrop}
            className={`relative border-[1.5px] border-dashed transition-colors duration-150 ease-out-soft focus-within:border-ink! ${
              drag ? "border-ink bg-hover" : "border-line-strong bg-white"
            }`}
          >
            <div className={`px-6 text-center max-[720px]:px-4 max-[720px]:py-7 ${compact ? "py-6" : "py-14"}`}>
              <h2 id="dz-title" className="m-0 text-xl leading-7 font-medium text-ink">
                {drag ? "Drop to upload" : compact ? "Add more invoices" : "Drop invoices here"}
              </h2>
              <p className="mt-1.5 mb-0 text-muted">
                PDF, PNG, JPG or HEIC · up to 20 MB each · German, French, Italian or English
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={start}
                  className={`${BTN_P} inline-flex min-h-11 items-center gap-2 rounded-lg px-[22px] text-[15px]`}
                >
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 15V3" />
                    <path d="m7 8 5-5 5 5" />
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  </svg>
                  Choose files
                </button>
                <button type="button" onClick={start} className={`${BTN_S} min-h-11 rounded-lg px-5 text-[15px]`}>
                  Try with 4 sample invoices
                </button>
              </div>
              <label htmlFor="file-in" className="sr-only">
                Choose invoice files from this computer
              </label>
              <input
                id="file-in"
                className="sr-only"
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.heic,application/pdf,image/png,image/jpeg,image/heic"
                onChange={start}
              />
            </div>

            <div className="flex flex-wrap border-t border-[rgba(23,23,23,0.10)]">
              <div className="flex min-w-0 flex-[1_1_300px] flex-wrap items-center gap-x-3 gap-y-2 px-5 py-4">
                <span className="text-muted">or forward to</span>
                <span className="mono text-[13px] [overflow-wrap:anywhere] text-ink">{AP_INBOX_EMAIL}</span>
                <button
                  type="button"
                  onClick={copyEmail}
                  aria-label={`Copy email address ${AP_INBOX_EMAIL}`}
                  className={`${BTN_S} inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-[13px]`}
                >
                  {st.copied ? (
                    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#166534" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  ) : (
                    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="9" y="9" width="12" height="12" rx="1" />
                      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
                    </svg>
                  )}
                  <span role="status">{st.copied ? "Copied" : "Copy"}</span>
                </button>
              </div>
              <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-2.5 border-l border-[rgba(23,23,23,0.10)] px-5 py-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="text-muted">or</span>
                  <button
                    type="button"
                    onClick={() => set({ folderOpen: !st.folderOpen })}
                    aria-expanded={st.folderOpen}
                    className="lnk min-h-9 border-0 bg-transparent p-0 text-sm font-medium"
                  >
                    connect a scanner folder
                  </button>
                  {st.folderWatching && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-pay-bg px-2.5 py-0.5 text-xs text-pay">
                      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                      Watching
                    </span>
                  )}
                </div>
                {st.folderOpen && (
                  <div className={`${m.rise} flex flex-col gap-1.5`}>
                    <label htmlFor="folder-path" className="text-[13px] font-medium text-body">
                      Folder path on the file server
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        id="folder-path"
                        className={`mono box-border min-h-9 min-w-0 flex-[1_1_220px] rounded-none border border-solid bg-white px-3 text-[13px] text-ink ${
                          fErr ? "border-stop" : "border-line-strong"
                        }`}
                        type="text"
                        value={st.folderPath}
                        onChange={(e) => set({ folderPath: e.target.value, folderErr: false, folderWatching: false })}
                        placeholder="\\fileserver\scans\ap"
                        aria-invalid={fErr}
                        aria-describedby="folder-help"
                      />
                      <button type="button" onClick={watchFolder} className={`${BTN_P} min-h-9 rounded-lg px-4 text-[13px]`}>
                        Watch folder
                      </button>
                    </div>
                    <div
                      id="folder-help"
                      role="status"
                      className={`text-xs leading-4 ${fErr ? "text-stop" : st.folderWatching ? "text-pay" : "text-muted"}`}
                    >
                      {folderMsg}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {rows.length > 0 ? (
            <section aria-labelledby="batch-title" className="rounded-lg border border-[rgba(23,23,23,0.10)] bg-white">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 px-5 pt-4 pb-3">
                <h2 id="batch-title" className="m-0 text-base leading-6 font-medium text-ink">
                  This batch
                </h2>
                <span role="status" aria-live="polite" className="num text-[13px] text-muted">
                  {svcDown ? rows.length + " files queued · paused" : finished + " of " + rows.length + " files processed"}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Batch progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                className="mx-5 h-[3px] bg-hover"
              >
                <div className="h-[3px] bg-ink transition-[width] duration-150 ease-out-soft" style={{ width: pct + "%" }} />
              </div>

              <div className="mt-2">
                {rows.map((r) => (
                  <div
                    key={r.f.key}
                    className={`${m.rise} flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-[rgba(23,23,23,0.10)] px-5 py-4`}
                  >
                    <div className="flex min-w-0 flex-[1_1_240px] items-start gap-3">
                      {r.f.kind === "Photo" ? (
                        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
                          <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                          <circle cx="12" cy="13" r="3" />
                        </svg>
                      ) : (
                        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
                          <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                          <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                        </svg>
                      )}
                      <div className="min-w-0">
                        <div className="mono text-[13px] [overflow-wrap:anywhere] text-ink">{r.f.name}</div>
                        <div className="text-xs text-muted">{r.meta}</div>
                      </div>
                    </div>

                    <div className="min-w-0 flex-[3_1_380px]">
                      <div className="text-[13px] leading-5" style={{ color: r.statusColor }}>
                        {r.statusText}
                      </div>
                      <ol
                        aria-label={"Steps for " + r.f.name}
                        className="mt-1.5 mb-0 grid list-none grid-cols-5 gap-1 p-0"
                      >
                        {r.steps.map((s) => (
                          <li key={s.label} aria-label={s.aria}>
                            <div className={`h-1 ${s.isActive ? m.pulse : ""}`} style={{ background: s.bar }} />
                            <div
                              className={`mt-1.5 text-xs leading-4 max-[720px]:hidden ${s.isActive || s.isErr ? "font-medium" : "font-normal"}`}
                              style={{ color: s.lbl }}
                            >
                              {s.label}
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>

                    <div className="flex min-w-0 flex-[1_1_240px] flex-wrap items-center justify-end gap-x-3 gap-y-2">
                      {r.done && (
                        <>
                          <DecisionChip decision={r.dec}>
                            <DecisionIcon decision={r.dec} />
                          </DecisionChip>
                          <span className="num text-[13px] whitespace-nowrap text-ink">
                            {r.x.cur} {fmt(r.x.total)}
                          </span>
                          <Link
                            href={routes.invoice(r.x.id)}
                            aria-label={"Open " + r.x.vendor + " invoice"}
                            className={`${BTN_S} inline-flex min-h-9 items-center rounded-lg px-3.5 text-[13px] no-underline`}
                          >
                            Open
                          </Link>
                        </>
                      )}
                      {r.err && (
                        <>
                          <button
                            type="button"
                            onClick={() => retry(r.f.key)}
                            aria-label={"Retry " + r.f.name}
                            className={`${BTN_P} min-h-9 rounded-lg px-3.5 text-[13px]`}
                          >
                            Retry
                          </button>
                          <button
                            type="button"
                            onClick={() => remove(r.f.key)}
                            aria-label={"Remove " + r.f.name}
                            className={`${BTN_S} min-h-9 rounded-lg px-3.5 text-[13px]`}
                          >
                            Remove
                          </button>
                        </>
                      )}
                      {r.busy && <span className="text-xs text-muted">{r.busyLabel}</span>}
                    </div>

                    {r.err && (
                      <div role="alert" className="flex flex-[1_1_100%] items-start gap-2 bg-stop-bg px-3 py-2.5 text-[13px] text-body">
                        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#b42318" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
                          <circle cx="12" cy="12" r="9" />
                          <path d="M12 7.5v5" />
                          <path d="M12 16.5h.01" />
                        </svg>
                        <span>Can&apos;t read page 2: the photo is too dark. Retake it in daylight or upload the PDF.</span>
                      </div>
                    )}
                    {r.done && (
                      <div className="flex-[1_1_100%] pl-8 text-[13px] text-body">
                        {r.x.vendor} · {r.reason}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {isDone && (
                <div
                  className={`${m.rise} flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-t border-[rgba(23,23,23,0.10)] bg-page p-5`}
                >
                  <div className="min-w-0 flex-[1_1_360px]">
                    <h3 className="m-0 text-base leading-6 font-medium text-ink">
                      {nErr
                        ? decided + " of " + rows.length + " files have a recommendation. " + nErr + " needs a better scan."
                        : "All " + rows.length + " files have a recommendation."}
                    </h3>
                    <dl className="mt-2.5 mb-0 flex flex-wrap gap-x-6 gap-y-2">
                      {sumItems.map((s) => (
                        <div key={s.label} className="flex items-center gap-2">
                          <span aria-hidden="true" className="size-2 rounded-full" style={{ background: s.color }} />
                          <dt className="text-muted">{s.label}</dt>
                          <dd className="num m-0 font-medium text-ink">{s.n}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="num mt-2.5 mb-0 text-[13px] text-muted">
                      CHF {fmt(chfTotal)} in this batch{anyEur ? ` (EUR converted at ${FX_EUR_CHF})` : ""}. Recommendations
                      wait in the inbox until someone releases or blocks them.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => set({ phase: "idle", files: [], t: 0 })}
                      className={`${BTN_S} min-h-11 rounded-lg px-5 text-[15px]`}
                    >
                      Upload more
                    </button>
                    <Link
                      href={routes.inbox}
                      className={`${BTN_P} inline-flex min-h-11 items-center gap-2 rounded-lg px-[22px] text-[15px] no-underline`}
                    >
                      Go to inbox
                      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12h14" />
                        <path d="m12 5 7 7-7 7" />
                      </svg>
                    </Link>
                  </div>
                </div>
              )}
            </section>
          ) : (
            <p className="m-0 text-[13px] text-muted">
              Files you add show up here with each step: upload, text reading, field extraction, checks against your
              records and the decision.
            </p>
          )}
        </div>

        <UploadAside />
      </div>
    </main>
  );
}

function DecisionIcon({ decision }: { decision: Decision }) {
  const p = {
    "aria-hidden": true,
    width: 14,
    height: 14,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  } as const;
  if (decision === "pay")
    return (
      <svg {...p}>
        <path d="M20 6 9 17l-5-5" />
      </svg>
    );
  if (decision === "review")
    return (
      <svg {...p}>
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
        <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      </svg>
    );
  return (
    <svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="m5.7 5.7 12.6 12.6" />
    </svg>
  );
}

/** Reads `?view=` and renders the screen. Wrap in `<Suspense>`. */
export function UploadScreenFromParams() {
  const view = parseUploadView(useSearchParams().get("view"));
  return <UploadScreen key={view} view={view} />;
}
