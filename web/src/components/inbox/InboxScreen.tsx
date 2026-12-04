"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { INVOICES } from "@/data/invoices";
import { AP_LEAD, CSV_FILE, INBOX_TABS, TAB_EMPTY, type InboxTab } from "@/data/inbox";
import { confidenceOf, ruleScope } from "@/lib/confidence";
import { docsOf, rowOf, SOURCES, viewOf } from "@/lib/dataset";
import { datasetActions, useDataset } from "@/lib/dataset-store";
import { chf, days, fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import { Check, DbOff, Download, InboxTray, Retry, Search, Send, Upload } from "./icons";
import { useAssistantScreen } from "@/components/assistant/screen";
import { liveStatus } from "@/components/assistant/status";
import { actions, getDetailState, useDetailState } from "@/components/invoice/store";
import { useOpenUpload } from "@/components/upload/UploadContext";
import { RISE, ReleaseDialog, Toast, type ToastState } from "./InboxOverlays";
import { InvoiceTable, type InboxRow, type Sort, type SortKey } from "./InvoiceTable";

type View = "normal" | "empty" | "loading" | "error";
const VIEWS: View[] = ["normal", "empty", "loading", "error"];

const IN_TAB: Record<InboxTab, (x: InboxRow) => boolean> = {
  all: () => true,
  pay: (x) => x.decision === "pay",
  dontpay: (x) => x.decision === "not_pay",
  review: (x) => x.decision === "review",
  wrong: (x) => !!x.ds?.modelSaid,
};

const BTN_S_SM =
  "btn-s inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#d4d4d4] bg-surface px-3.5 text-sm font-medium text-body";
const LINK_BTN =
  "min-h-9 border-0 bg-transparent px-1 text-sm font-medium text-ink hover:text-black hover:underline";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The invoice inbox (Queue.dc.html). */
export function InboxScreen() {
  const params = useSearchParams();
  const openUpload = useOpenUpload();
  const raw = params.get("view") as View | null;
  const propView: View = raw && VIEWS.includes(raw) ? raw : "normal";

  const rawTab = params.get("tab") as InboxTab | null;
  const [tab, setTab] = useState<InboxTab>(rawTab && rawTab in IN_TAB ? rawTab : "all");
  const [q, setQ] = useState("");
  const [sort, setSortState] = useState<Sort>(null);
  const [grouped, setGrouped] = useState(params.get("group") === "vendor");
  const [sel, setSel] = useState<Record<string, boolean>>({});
  // Decisions live in the invoice store, so a release here, on the invoice page or
  // through the assistant shows up everywhere.
  const S = useDetailState();
  const [confirm, setConfirm] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [retry, setRetry] = useState<"loading" | "done" | null>(null);

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    const t = timers.current;
    return () => t.forEach(clearTimeout);
  }, []);
  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));
  const toastSeq = useRef(0);
  const showToast = (text: string, undo?: () => void) => {
    const id = ++toastSeq.current;
    setToast({ id, text, undo: undo ?? null });
    later(() => setToast((cur) => (cur && cur.id === id ? null : cur)), 7000);
  };

  let view = propView;
  if (view === "error" && retry === "loading") view = "loading";
  if (view === "error" && retry === "done") view = "normal";
  const loading = view === "loading";

  // The data set chosen in Settings: the real train or test invoices, or the 12 hand-made ones.
  const ds = useDataset();
  const source = ds.source;
  const src = SOURCES.find((s) => s.key === source) ?? SOURCES[0];
  const real: InboxRow[] | null = useMemo(
    () =>
      source === "sample"
        ? null
        : docsOf(source).map((rec) => {
            const d = ds.dec[rec.id];
            const v = viewOf(rec, source, ds.edits[rec.id]);
            const row = rowOf(v, d ?? "open");
            // The dial gives the answer. When a person, or what was learned from them, switched it, say so.
            const c = confidenceOf(v, ds.conf, ds.rules);
            if (!c.flipped) return row;
            const issue = c.mine != null ? "Changed by you" : `Learned: ${ruleScope(c.learned!.rules[0])}`;
            return { ...row, decision: c.decision, failed: c.decision === "pay" ? null : row.failed, reason: issue, ds: { ...row.ds, issue } };
          }),
    [source, ds.edits, ds.dec, ds.conf, ds.rules],
  );
  const all: InboxRow[] =
    view === "empty"
      ? []
      : (real ??
        INVOICES.map((x) => ({
          ...x,
          status: liveStatus(S, x.id),
          dueDays: days(x.due),
          chf: chf(x),
        })));
  // Real invoices are pay or don't pay, never "needs review"; the train set adds the model's wrong calls.
  const tabs =
    source === "sample"
      ? INBOX_TABS
      : [...INBOX_TABS.filter(([k]) => k !== "review"), ...(source === "train" ? [["wrong", "Model wrong"] as const] : [])];
  const tabNow: InboxTab = tabs.some(([k]) => k === tab) ? tab : "all";

  // Search
  const query = q.trim().toLowerCase();
  const qNum = query.replace(/['\s]/g, "").replace(",", ".");
  const filtersActive = !!query;
  let list = all.filter(IN_TAB[tabNow]).filter((x) => {
    if (!query) return true;
    const hay = [x.vendor, x.number, fmt(x.total), x.total.toFixed(2), `${x.cur} ${fmt(x.total)}`].join(" | ").toLowerCase();
    return hay.includes(query) || (!!qNum && /^[0-9.]+$/.test(qNum) && x.total.toFixed(2).includes(qNum));
  });
  if (sort) {
    const k = sort.key === "amount" ? (x: InboxRow) => x.chf : (x: InboxRow) => x.dueDays;
    const m = sort.dir === "asc" ? 1 : -1;
    list = [...list].sort((a, b) => (k(a) - k(b)) * m);
  } else {
    list = [...list].sort((a, b) => (a.received < b.received ? 1 : -1));
  }

  const onSort = (k: SortKey) => {
    if (sort?.key !== k) setSortState({ key: k, dir: k === "amount" ? "desc" : "asc" });
    else if ((k === "amount" && sort.dir === "desc") || (k === "due" && sort.dir === "asc"))
      setSortState({ key: k, dir: sort.dir === "asc" ? "desc" : "asc" });
    else setSortState(null);
  };

  // Selection and bulk release
  const selected = all.filter((x) => sel[x.id]);
  const selCount = selected.length;
  const alreadyReleased = selected.filter((x) => x.status === "released").length;
  const needDecision = selected.filter((x) => x.status !== "released" && x.decision !== "pay").length;
  const failedPay = selected.filter((x) => x.status !== "released" && x.decision === "pay" && x.failed).length;
  const releasable = selected.filter((x) => x.status === "open" && x.decision === "pay" && !x.failed);
  const canRelease = selCount > 0 && releasable.length === selCount;
  const why: string[] = [];
  if (needDecision) why.push(`${needDecision} selected ${needDecision === 1 ? "needs" : "need"} a decision first`);
  if (failedPay)
    why.push(`${failedPay} selected ${failedPay === 1 ? "has" : "have"} a failed check, release from the invoice page`);
  if (alreadyReleased) why.push(`${alreadyReleased} already released`);
  const relTotal = releasable.reduce((s, x) => s + x.chf, 0);

  const doRelease = () => {
    const prev = getDetailState().dec;
    const n = releasable.length;
    actions.bulkRelease(INVOICES.filter((x) => releasable.some((r) => r.id === x.id)));
    // Real train / test invoices keep their decisions in the data-set store.
    const realIds = releasable.filter((x) => x.ds).map((x) => x.id);
    realIds.forEach((id) => datasetActions.decide(id, "released"));
    setSel({});
    setConfirm(false);
    showToast(`Released ${plural(n, "payment", "payments")} · CHF ${fmt(relTotal)} · stamped 10:42 by Saif K.`, () => {
      actions.restoreDec(prev);
      realIds.forEach((id) => datasetActions.decide(id, null));
      setToast(null);
    });
  };

  const exportCsv = () => {
    const lines = selected.map((x) =>
      [x.vendor, x.number, x.ds ? "" : x.lang, x.ds ? "" : x.source, x.ds ? (x.ds.due ?? "") : x.due, x.cur, x.total.toFixed(2), x.decision, x.status, x.failed || ""]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(","),
    );
    const csv = ["vendor,number,language,source,due,currency,total,decision,status,failed_check", ...lines].join("\n");
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      a.download = CSV_FILE;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      // Download blocked: the toast still confirms the export.
    }
    showToast(`Exported ${plural(selCount, "row", "rows")} to ${CSV_FILE}`);
  };


  // What the assistant sees of this screen, and what it may change on it.
  useAssistantScreen({
    id: "inbox",
    label: `Inbox · ${tabs.find(([k]) => k === tabNow)?.[1] ?? "All"}${query ? ` · “${q.trim()}”` : ""} · ${plural(list.length, "row", "rows")}`,
    snapshot: () => ({
      view,
      data_set: source,
      tab: tabNow,
      search: q.trim() || null,
      sort: sort ? `${sort.key} ${sort.dir}` : "newest first",
      grouped_by_vendor: grouped,
      rows_shown_in_order: list.map((x) => x.id),
      selected: selected.map((x) => x.id),
    }),
    handle: (cmd) => {
      if (typeof cmd.tab === "string" && cmd.tab in IN_TAB) {
        setTab(cmd.tab as InboxTab);
        setSel({});
      }
      if (typeof cmd.query === "string") setQ(cmd.query);
      if (typeof cmd.grouped === "boolean") setGrouped(cmd.grouped);
    },
  });

  const showTable = view === "normal" || loading;
  const rows = loading ? [] : list;
  const anySelected = selCount > 0 && showTable && !loading;

  return (
    <>
      <main className="mx-auto box-border flex max-w-[1520px] flex-col gap-4 px-8 pt-6 pb-12 max-[720px]:p-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">Inbox</h1>
            <p className="m-0 mt-1 text-[13px] leading-5 text-muted">
              {src.label} · {src.n} invoices · {source === "train" ? "answers known" : source === "test" ? "model answers only" : "hand-made"} ·{" "}
              <Link href={routes.settings} className="lnk">
                Change in Settings
              </Link>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={openUpload}
              className="btn-p box-border inline-flex min-h-11 items-center gap-2 rounded-lg border-0 bg-ink px-5 text-sm font-medium text-white"
            >
              <Upload />
              Upload invoices
            </button>
          </div>
        </div>

        <section aria-label="Invoices" className="rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[rgba(23,23,23,0.10)] px-3 max-[720px]:pb-3">
          <div role="group" aria-label="Saved views" className="flex flex-wrap gap-x-1">
            {tabs.map(([key, label]) => {
              const on = tabNow === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setTab(key);
                    setSel({});
                  }}
                  className={`inline-flex h-12 items-center gap-2 border-0 bg-transparent px-3 text-sm font-medium transition-[color,box-shadow] duration-150 ease-out-soft hover:text-ink motion-reduce:transition-none ${
                    on ? "text-ink shadow-[inset_0_-2px_0_#171717]" : "text-muted"
                  }`}
                >
                  {label}
                  <span
                    className={`num box-border inline-flex h-5 min-w-5 items-center justify-center rounded-lg px-1.5 text-xs font-medium ${
                      on ? "bg-ink text-white" : "bg-hover text-body"
                    }`}
                  >
                    {loading || view === "error" ? "–" : all.filter(IN_TAB[key]).length}
                  </span>
                </button>
              );
            })}
          </div>
            <button
              type="button"
              aria-pressed={grouped}
              onClick={() => setGrouped((g) => !g)}
              className={`ml-auto inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium ${
                grouped ? "border-ink bg-ink text-white" : "btn-s border-[#d4d4d4] bg-surface text-body"
              }`}
            >
              Group by vendor
            </button>
            <div className="relative w-[300px] max-w-full">
              <label htmlFor="q" className="absolute size-px overflow-hidden [clip:rect(0_0_0_0)]">
                Search
              </label>
              <Search stroke="#525252" className="absolute top-2.5 left-3" />
              <input
                id="q"
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search vendor, number or amount"
                autoComplete="off"
                className="box-border h-9 w-full rounded-lg border border-[#d4d4d4] bg-surface pr-3 pl-9 text-sm text-ink"
              />
            </div>
          </div>

          {anySelected && (
            <div
              role="region"
              aria-label="Bulk actions"
              className={`${RISE} starting:translate-y-2 mx-4 mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-[rgba(23,23,23,0.10)] bg-hover py-2.5 pr-3 pl-4`}
            >
              <span className="num text-sm font-medium text-ink">{selCount} selected</span>
              <span aria-hidden="true" className="h-5 w-px bg-[rgba(23,23,23,0.16)]" />
              <button
                type="button"
                onClick={() => canRelease && setConfirm(true)}
                disabled={!canRelease}
                aria-describedby="rel-why"
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-4 text-sm font-medium ${
                  canRelease
                    ? "btn-p border-0 bg-ink text-white"
                    : "cursor-not-allowed border border-[#C9D1DE] bg-page text-muted"
                }`}
              >
                <Check />
                Release {plural(selCount, "payment", "payments")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSel({});
                  showToast(`Sent ${plural(selCount, "invoice", "invoices")} to ${AP_LEAD}`);
                }}
                className={BTN_S_SM}
              >
                <Send />
                Send to AP lead
              </button>
              <button type="button" onClick={exportCsv} className={BTN_S_SM}>
                <Download />
                Export CSV
              </button>
              <span id="rel-why" className="text-[13px] leading-5 text-review">
                {canRelease ? "" : why.join(" · ")}
              </span>
              <button type="button" onClick={() => setSel({})} className={`${LINK_BTN} ml-auto`}>
                Clear selection
              </button>
            </div>
          )}

          {view === "error" && (
            <div role="alert" className="m-4 flex flex-wrap items-start gap-4 border border-stop-line bg-stop-bg p-6">
              <DbOff size={20} stroke="#b42318" className="mt-0.5 flex-none" />
              <div className="min-w-0 flex-[1_1_420px]">
                <h2 className="m-0 text-base leading-6 font-medium text-ink">Can’t reach the company database</h2>
                <p className="m-0 mt-1 max-w-[680px] text-sm leading-[22px] text-body">
                  Invoices are still being read, but the checks against vendor master, bank details, past payments and
                  purchase orders can’t run. Decisions are paused, so nothing is released on a partial check.
                </p>
                <p className="mono m-0 mt-2 text-xs leading-[18px] text-muted">
                  erp-db-01.internal:5432 · connection refused · last good sync 09:31:12
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setRetry("loading");
                      later(() => setRetry("done"), 1200);
                    }}
                    className="btn-p inline-flex min-h-11 items-center gap-2 rounded-lg border-0 bg-ink px-5 text-sm font-medium text-white"
                  >
                    <Retry />
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => showToast("IT on-call notified · ticket OPS-4412")}
                    className="btn-s min-h-11 rounded-lg border border-[#d4d4d4] bg-surface px-5 text-sm font-medium text-body"
                  >
                    Tell IT
                  </button>
                </div>
              </div>
            </div>
          )}

          {view === "empty" && (
            <div className="flex flex-col items-center gap-2 px-6 pt-16 pb-[72px] text-center">
              <InboxTray size={40} stroke="#166534" />
              <h2 className="m-0 mt-2 text-xl leading-7 font-medium text-ink">Inbox zero</h2>
              <p className="m-0 max-w-[460px] text-sm leading-[22px] text-muted">
                Every invoice has a decision. New ones land here as soon as they are uploaded or arrive at the AP mailbox.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={openUpload}
                  className="btn-p box-border inline-flex min-h-11 items-center rounded-lg border-0 bg-ink px-5 text-sm font-medium text-white"
                >
                  Upload invoices
                </button>
                <Link
                  href={routes.audit}
                  className="btn-s box-border inline-flex min-h-11 items-center rounded-lg border border-[#d4d4d4] bg-surface px-5 text-sm font-medium text-body no-underline"
                >
                  See today’s audit log
                </Link>
              </div>
            </div>
          )}

          {showTable && (
            <>
              <InvoiceTable rows={rows} loading={loading} sort={sort} onSort={onSort} selected={sel} grouped={grouped} />

              {view === "normal" && rows.length === 0 && (
                <div role="status" className="border-t border-[rgba(23,23,23,0.06)] px-6 py-12 text-center">
                  <p className="m-0 text-base leading-6 font-medium text-ink">
                    {filtersActive ? "No invoices match." : TAB_EMPTY[tabNow]}
                  </p>
                  <p className="m-0 mt-1 text-sm leading-5 text-muted">
                    {filtersActive ? "Try a shorter search." : "Switch views or upload new invoices."}
                  </p>
                  {filtersActive && (
                    <button
                      type="button"
                      onClick={() => setQ("")}
                      className="btn-s mt-4 min-h-9 rounded-lg border border-[#d4d4d4] bg-surface px-4 text-sm font-medium text-body"
                    >
                      Clear search
                    </button>
                  )}
                </div>
              )}

            </>
          )}
        </section>
      </main>

      {confirm && canRelease && (
        <ReleaseDialog rows={releasable} total={relTotal} onCancel={() => setConfirm(false)} onRelease={doRelease} />
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}

