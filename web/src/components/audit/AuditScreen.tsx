"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  AUDIT_ACTORS,
  AUDIT_DEFAULT_FROM,
  AUDIT_DEFAULT_TO,
  AUDIT_EVENTS,
  AUDIT_TYPE_LABEL,
  AUDIT_TYPES,
  chainEvents,
  shortHash,
  type AuditActor,
  type AuditType,
  type ChainedEvent,
} from "@/data/audit";
import { routes } from "@/lib/routes";
import { AuditEventRow } from "./AuditEventRow";
import { Check, Close, DbOff, Download, EmptyDoc, Lock, Retry, SignedDoc } from "./icons";
import motion from "./motion.module.css";

type View = "normal" | "empty" | "loading" | "error";
const VIEWS: View[] = ["normal", "empty", "loading", "error"];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SKELETON = [420, 360, 480, 300, 440, 380, 340, 460];

const BTN_S = "rounded-lg border border-[#d4d4d4] bg-surface text-sm font-medium text-body hover:bg-hover";
const LINK_BTN = "lnk min-h-9 border-0 bg-transparent px-2 text-sm font-medium";
const FIELD = "h-9 rounded-none border border-[#d4d4d4] bg-surface px-2 text-sm text-ink";
const LABEL = "text-[13px] leading-4 font-medium text-body";

type Toast = { id: number; text: string };

function dayLabel(k: string): string {
  const [y, m, d] = k.split("-").map(Number);
  return `${WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d} ${MONTHS[m - 1]} ${y}`;
}

/** The audit log (Audit.dc.html). */
export function AuditScreen() {
  const params = useSearchParams();
  const raw = params.get("view") as View | null;
  const propView: View = raw && VIEWS.includes(raw) ? raw : "normal";

  const [from, setFrom] = useState(AUDIT_DEFAULT_FROM);
  const [to, setTo] = useState(AUDIT_DEFAULT_TO);
  const [actor, setActor] = useState<"any" | AuditActor>("any");
  const [types, setTypes] = useState<AuditType[]>([]);
  const [open, setOpen] = useState<Record<string, boolean>>({ "e-12": true });
  const [newest, setNewest] = useState(true);
  const [verify, setVerify] = useState<"idle" | "running" | "ok">("idle");
  const [toast, setToast] = useState<Toast | null>(null);
  const [retry, setRetry] = useState<"loading" | "done" | null>(null);

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    const t = timers.current;
    return () => t.forEach(clearTimeout);
  }, []);
  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));
  const toastSeq = useRef(0);
  const showToast = (text: string) => {
    const id = ++toastSeq.current;
    setToast({ id, text });
    later(() => setToast((cur) => (cur && cur.id === id ? null : cur)), 7000);
  };

  let view = propView;
  if (view === "error" && retry === "loading") view = "loading";
  if (view === "error" && retry === "done") view = "normal";
  const isEmptyView = view === "empty";
  const isLoading = view === "loading";
  const isError = view === "error";
  const noData = isEmptyView || isError;

  const all: ChainedEvent[] = chainEvents(noData ? [] : AUDIT_EVENTS);
  const headHash = all.length ? all[all.length - 1].hash : "";

  const dateError = !!(from && to && from > to);
  const filtersActive = from !== AUDIT_DEFAULT_FROM || to !== AUDIT_DEFAULT_TO || actor !== "any" || types.length > 0;
  let list = all.filter((e) => {
    const day = e.ts.slice(0, 10);
    if (dateError) return false;
    if (from && day < from) return false;
    if (to && day > to) return false;
    if (actor !== "any" && e.actor !== actor) return false;
    if (types.length && !types.includes(e.type)) return false;
    return true;
  });
  if (newest) list = list.slice().reverse();

  const order: string[] = [];
  const byDay: Record<string, ChainedEvent[]> = {};
  for (const e of list) {
    const k = e.ts.slice(0, 10);
    if (!byDay[k]) {
      byDay[k] = [];
      order.push(k);
    }
    byDay[k].push(e);
  }
  const days = isLoading ? [] : order;

  const allOpen = list.length > 0 && list.every((e) => open[e.id]);
  const exportDisabled = isLoading || noData;

  const clearFilters = () => {
    setFrom(AUDIT_DEFAULT_FROM);
    setTo(AUDIT_DEFAULT_TO);
    setActor("any");
    setTypes([]);
  };

  const exportCsv = () => {
    const csv = ["seq,timestamp,type,actor,invoice,text,input_sha256,entry_sha256,prev_sha256"]
      .concat(
        list.map((e) =>
          [e.seq, e.ts, AUDIT_TYPE_LABEL[e.type], AUDIT_ACTORS[e.actor], e.inv || "", e.text, e.inputFull, e.hash, e.prev]
            .map((v) => `"${String(v).replace(/"/g, '""')}"`)
            .join(","),
        ),
      )
      .join("\n");
    const name = `audit_${from}_${to}.csv`;
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      // Download blocked: the toast still confirms what would have been exported.
    }
    showToast(`Exported ${list.length} entries to ${name}, with hashes`);
  };

  const exportPdf = () =>
    showToast(`Signed PDF ready: ${list.length} entries, signed with the org key, chain head ${shortHash(headHash)}`);

  const runVerify = () => {
    setVerify("running");
    later(() => setVerify("ok"), 900);
  };

  const chainText = isLoading
    ? "Checking chain…"
    : isError
      ? "Chain not checked"
      : isEmptyView
        ? "Chain empty"
        : verify === "running"
          ? `Verifying ${all.length} entries…`
          : verify === "ok"
            ? `Chain intact · ${all.length} of ${all.length} hashes match · head ${shortHash(headHash)}`
            : `Last verified 09:31 · head ${shortHash(headHash)}`;

  const showBody = !isLoading && !noData;

  return (
    <main className="mx-auto box-border flex max-w-[1520px] flex-col gap-4 px-8 pt-6 pb-12 max-[720px]:p-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">Audit log</h1>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={exportCsv}
            disabled={exportDisabled}
            className={`${BTN_S} inline-flex min-h-11 items-center gap-2 px-5`}
          >
            <Download />
            Export for auditor (CSV)
          </button>
          <button
            onClick={exportPdf}
            disabled={exportDisabled}
            className={`${BTN_S} inline-flex min-h-11 items-center gap-2 px-5`}
          >
            <SignedDoc />
            Export signed PDF
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface px-4 py-3">
        <Lock size={20} stroke="#262626" className="flex-none" />
        <p className="m-0 flex-[1_1_360px] text-sm leading-5 text-body">
          Entries can’t be edited or deleted. Each entry is hashed and chained to the one before it, so any change breaks the
          chain.
        </p>
        <span
          role="status"
          className={`num text-[13px] leading-5 ${verify === "ok" && showBody ? "font-medium text-pay" : "text-muted"}`}
        >
          {chainText}
        </span>
        <button
          onClick={runVerify}
          disabled={verify === "running" || isLoading || noData}
          className={`${BTN_S} min-h-9 px-4`}
        >
          {verify === "running" ? "Verifying…" : "Verify chain"}
        </button>
      </div>

      <section aria-label="Entries" className="rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3 border-b border-[rgba(23,23,23,0.10)] p-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="from" className={LABEL}>
              From
            </label>
            <input
              id="from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              min="2026-11-01"
              max="2026-12-04"
              className={FIELD}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="to" className={LABEL}>
              To
            </label>
            <input
              id="to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              min="2026-11-01"
              max="2026-12-04"
              className={FIELD}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="actor" className={LABEL}>
              Actor
            </label>
            <select
              id="actor"
              value={actor}
              onChange={(e) => setActor(e.target.value as "any" | AuditActor)}
              className={`${FIELD} min-w-[176px]`}
            >
              <option value="any">Anyone</option>
              {(Object.keys(AUDIT_ACTORS) as AuditActor[]).map((k) => (
                <option key={k} value={k}>
                  {AUDIT_ACTORS[k]}
                </option>
              ))}
            </select>
          </div>
          <div role="group" aria-labelledby="types-l" className="flex min-w-0 flex-[1_1_520px] flex-col gap-1">
            <span id="types-l" className={LABEL}>
              Event type
            </span>
            <div className="flex flex-wrap gap-1">
              {AUDIT_TYPES.map(([key, label]) => {
                const on = types.includes(key);
                return (
                  <button
                    key={key}
                    onClick={() => setTypes((t) => (on ? t.filter((x) => x !== key) : t.concat(key)))}
                    aria-pressed={on}
                    className={`h-9 rounded-lg border px-3.5 text-[13px] font-medium whitespace-nowrap hover:border-ink ${
                      on ? "border-ink bg-ink text-white" : "border-[#d4d4d4] bg-surface text-body"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
          {filtersActive && (
            <button onClick={clearFilters} className="lnk h-9 border-0 bg-transparent px-1 text-sm font-medium">
              Clear filters
            </button>
          )}
        </div>

        {dateError && (
          <p
            role="alert"
            className="m-0 border-b border-[rgba(23,23,23,0.10)] bg-review-bg px-4 py-2 text-[13px] leading-5 text-review"
          >
            “From” is after “To”. Showing nothing until the range is valid.
          </p>
        )}

        {showBody && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[rgba(23,23,23,0.10)] px-4 py-2">
            <span className="num text-[13px] text-muted" role="status">
              Showing {list.length} of {all.length} entries
            </span>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setNewest((n) => !n)} className={LINK_BTN}>
                {newest ? "Newest first" : "Oldest first"}
              </button>
              <button
                onClick={() => {
                  const n: Record<string, boolean> = {};
                  if (!allOpen) list.forEach((e) => (n[e.id] = true));
                  setOpen(n);
                }}
                className={LINK_BTN}
              >
                {allOpen ? "Collapse all" : "Expand all"}
              </button>
            </div>
          </div>
        )}

        {isLoading && (
          <div aria-busy="true" aria-label="Loading entries">
            <div className="px-4 pt-4 pb-2">
              <span className="sk block h-3.5 w-40" />
            </div>
            {SKELETON.map((w, i) => (
              <div key={i} className="flex h-14 items-center gap-6 border-b border-[rgba(23,23,23,0.06)] px-4">
                <span className="sk block h-3 w-16 flex-none" />
                <span className="sk block h-3 w-[120px] flex-none" />
                <span className="sk block h-3 max-w-[60%]" style={{ width: w }} />
                <span className="sk ml-auto block h-3 w-24 flex-none" />
              </div>
            ))}
          </div>
        )}

        {isEmptyView && (
          <div className="flex flex-col items-center gap-2 px-6 pt-16 pb-[72px] text-center">
            <EmptyDoc size={40} stroke="#525252" />
            <h2 className="m-0 mt-2 text-xl leading-7 font-medium text-ink">No entries yet</h2>
            <p className="m-0 max-w-[480px] text-sm leading-[22px] text-muted">
              The trail starts with the first invoice. Every ingest, model decision, release, block, override and settings
              change is written here, hashed and chained.
            </p>
            <Link
              href={routes.upload}
              className="btn-p mt-4 box-border inline-flex min-h-11 items-center rounded-lg bg-ink px-5 text-sm font-medium text-white no-underline"
            >
              Upload invoices
            </Link>
          </div>
        )}

        {isError && (
          <div
            role="alert"
            className="m-4 flex flex-wrap items-start gap-4 border border-stop-line bg-stop-bg p-6"
          >
            <DbOff size={20} stroke="#b42318" className="mt-0.5 flex-none" />
            <div className="min-w-0 flex-[1_1_420px]">
              <h2 className="m-0 text-base leading-6 font-medium text-ink">Can’t reach the audit store</h2>
              <p className="m-0 mt-1 max-w-[680px] text-sm leading-[22px] text-body">
                Entries are still being written and chained on the server, but this page can’t read them. Nothing was changed.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  onClick={() => {
                    setRetry("loading");
                    later(() => setRetry("done"), 900);
                  }}
                  className="btn-p inline-flex min-h-11 items-center gap-2 rounded-lg border-0 bg-ink px-5 text-sm font-medium text-white"
                >
                  <Retry />
                  Retry
                </button>
              </div>
            </div>
          </div>
        )}

        {showBody && list.length === 0 && (
          <div role="status" className="px-6 py-12 text-center">
            <p className="m-0 text-base leading-6 font-medium text-ink">No entries match these filters.</p>
            <p className="m-0 mt-1 text-sm leading-5 text-muted">Widen the date range or pick other event types.</p>
            <button onClick={clearFilters} className={`${BTN_S} mt-4 min-h-9 px-4`}>
              Clear filters
            </button>
          </div>
        )}

        {days.map((k) => {
          const evs = byDay[k];
          return (
            <div key={k}>
              <h2 className="m-0 bg-surface px-4 pt-4 pb-2 text-sm leading-5 font-medium text-ink">
                {dayLabel(k)}{" "}
                <span className="num font-normal text-muted">
                  · {evs.length} {evs.length === 1 ? "entry" : "entries"}
                </span>
              </h2>
              <ol className="m-0 list-none p-0">
                {evs.map((e) => (
                  <AuditEventRow
                    key={e.id}
                    e={e}
                    open={!!open[e.id]}
                    onToggle={() =>
                      setOpen((o) => {
                        const n = { ...o };
                        if (n[e.id]) delete n[e.id];
                        else n[e.id] = true;
                        return n;
                      })
                    }
                  />
                ))}
              </ol>
            </div>
          );
        })}

        {showBody && (
          <p className="m-0 border-t border-[rgba(23,23,23,0.10)] px-4 py-3 text-[13px] leading-5 text-muted">
            Times are Europe/Zurich. Hashes are SHA-256, shortened here; hover for the full value. Retention: 10 years (OR
            Art. 958f).
          </p>
        )}
      </section>

      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-6 left-4 z-50 flex justify-center"
      >
        {toast && (
          <div
            key={toast.id}
            className={`${motion.rise} pointer-events-auto flex max-w-[600px] items-center gap-4 bg-ink py-3 pr-3 pl-4 text-sm leading-5 text-white shadow-[0_8px_24px_rgba(23,23,23,0.24)]`}
          >
            <Check stroke="#16a34a" strokeWidth={2} className="flex-none" />
            <span className="num">{toast.text}</span>
            <button
              onClick={() => setToast(null)}
              aria-label="Dismiss"
              className="inline-flex size-8 flex-none items-center justify-center border-0 bg-transparent text-white/72"
            >
              <Close />
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
