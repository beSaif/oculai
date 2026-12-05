"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { INBOX_TABS, TAB_EMPTY, type InboxTab } from "@/data/inbox";
import { datasetActions, useDataset, useRows } from "@/lib/dataset-store";
import { fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import { Check, DbOff, Download, InboxTray, Retry, Search, Upload } from "./icons";
import { UploadDialog, useOpenUpload } from "@/components/upload/UploadDialog";
import { useAssistantScreen } from "@/components/assistant/screen";
import { RISE, ReleaseDialog, Toast, type ToastState } from "./InboxOverlays";
import { ExportDialog } from "./ExportDialog";
import { setInboxOrder } from "@/lib/inbox-order";
import { RiskLegend } from "@/components/risk/RiskVisuals";
import { groupByVendor, InvoiceTable, type InboxRow, type Sort, type SortKey } from "./InvoiceTable";
import { useT, type T } from "@/lib/i18n";

type View = "normal" | "empty" | "loading" | "error";
const VIEWS: View[] = ["normal", "empty", "loading", "error"];

const IN_TAB: Record<InboxTab, (x: InboxRow) => boolean> = {
  all: () => true,
  pay: (x) => x.decision === "pay",
  dontpay: (x) => x.decision === "not_pay",
  wrong: (x) => !!x.ds.modelSaid,
};

const BTN_S_SM =
  "btn-s inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#d4d4d4] bg-surface px-3.5 text-sm font-medium text-body";
const LINK_BTN =
  "min-h-9 border-0 bg-transparent px-1 text-sm font-medium text-ink hover:text-black hover:underline";
const payments = (t: T, n: number) => (n === 1 ? t("1 payment") : t("{n} payments", { n }));
const rowsText = (t: T, n: number) => (n === 1 ? t("1 row") : t("{n} rows", { n }));
const desc = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

/** The invoice inbox (Queue.dc.html). */
export function InboxScreen() {
  const t = useT();
  const params = useSearchParams();
  const raw = params.get("view") as View | null;
  const propView: View = raw && VIEWS.includes(raw) ? raw : "normal";

  const rawTab = params.get("tab") as InboxTab | null;
  const [tab, setTab] = useState<InboxTab>(rawTab && rawTab in IN_TAB ? rawTab : "all");
  const [q, setQ] = useState("");
  const [sort, setSortState] = useState<Sort>(null);
  const [grouped, setGrouped] = useState(params.get("group") === "vendor");
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [confirm, setConfirm] = useState(false);
  const [exporting, setExporting] = useState(false);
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

  // The data set chosen in Settings. Decisions live in the data-set store, so a release
  // here, on the invoice page or through the assistant shows up everywhere.
  const ds = useDataset();
  const source = ds.source;
  const real = useRows();
  const all: InboxRow[] = view === "empty" ? [] : real;
  // Invoices are pay or don't pay; the train set adds the model's wrong calls.
  const tabs = [...INBOX_TABS, ...(source === "train" ? [["wrong", "Model wrong"] as const] : [])];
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
    const k = sort.key === "amount" ? (x: InboxRow) => x.chf : sort.key === "risk" ? (x: InboxRow) => x.risks.score : (x: InboxRow) => x.dueDays;
    const m = sort.dir === "asc" ? 1 : -1;
    // Ties by id, so the server and the browser sort them the same way.
    list = [...list].sort((a, b) => (k(a) - k(b)) * m || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  } else {
    // Newest first. Ties must return 0: a comparator that never does sorts equal dates
    // differently in V8 (server) and other engines (client), and hydration fails.
    // Uploads stay on top, in the order they came in.
    list = [...list].sort((a, b) => (a.uploaded || b.uploaded ? Number(!!b.uploaded) - Number(!!a.uploaded) : desc(a.ds.issued ?? "", b.ds.issued ?? "")));
  }

  const onSort = (k: SortKey) => {
    const first = k === "due" ? "asc" : "desc";
    if (sort?.key !== k) setSortState({ key: k, dir: first });
    else if (sort.dir === first)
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
  if (needDecision)
    why.push(needDecision === 1 ? t("1 selected needs a decision first") : t("{n} selected need a decision first", { n: needDecision }));
  if (failedPay)
    why.push(
      failedPay === 1
        ? t("1 selected has a failed check, release from the invoice page")
        : t("{n} selected have a failed check, release from the invoice page", { n: failedPay }),
    );
  if (alreadyReleased) why.push(t("{n} already released", { n: alreadyReleased }));
  const relTotal = releasable.reduce((s, x) => s + x.chf, 0);

  const doRelease = () => {
    const n = releasable.length;
    const ids = releasable.map((x) => x.id);
    ids.forEach((id) => datasetActions.decide(id, "released", "released"));
    setSel({});
    setConfirm(false);
    const at = new Date().toTimeString().slice(0, 5);
    showToast(t("Released {payments} · CHF {amount} · {time}", { payments: payments(t, n), amount: fmt(relTotal), time: at }), () => {
      ids.forEach((id) => datasetActions.decide(id, null));
      setToast(null);
    });
  };

  // Export opens a dialog (scope, preset, columns, format); the file is written by src/lib/export-csv.ts.
  const exportCsv = () => setExporting(true);
  const onExported = (n: number, file: string) => {
    setExporting(false);
    showToast(t("Exported {rows} to {file}", { rows: rowsText(t, n), file }));
  };

  // What the assistant sees of this screen, and what it may change on it.
  useAssistantScreen({
    id: "inbox",
    label: `${t("Inbox")} · ${t(tabs.find(([k]) => k === tabNow)?.[1] ?? "All")}${query ? ` · “${q.trim()}”` : ""} · ${rowsText(t, list.length)}`,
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

  // Previous / Next on the invoice page follow the rows as shown here, vendor groups included.
  const shownIds = (grouped ? groupByVendor(rows).flatMap((g) => g.rows) : rows).map((x) => x.id).join(",");
  useEffect(() => {
    if (view === "normal" && shownIds) setInboxOrder(shownIds.split(","));
  }, [view, shownIds]);
  const anySelected = selCount > 0 && showTable && !loading;

  // Upload: the header button, or files dropped anywhere on the inbox.
  const openUpload = useOpenUpload();
  const [dropping, setDropping] = useState(false);
  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

  return (
    <>
      <main
        onDragOver={(e) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          if (!dropping) setDropping(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
        }}
        onDrop={(e) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          setDropping(false);
          openUpload([...e.dataTransfer.files]);
        }}
        className={`relative mx-auto box-border flex max-w-[1520px] flex-col gap-4 px-8 pt-6 pb-12 max-[720px]:p-4 ${dropping ? "outline-[1.5px] -outline-offset-8 outline-ink outline-dashed" : ""}`}
      >
        {dropping && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-2 z-30 flex justify-center bg-hover/80 text-[20px] leading-7 font-medium text-ink">
            <span className="sticky top-[40vh] mt-[40vh] h-fit">{t("Drop to upload")}</span>
          </div>
        )}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">{t("Inbox")}</h1>
          </div>
          <button
            type="button"
            onClick={() => openUpload()}
            className="btn-p box-border inline-flex min-h-11 items-center gap-2 rounded-lg border-0 bg-ink px-5 text-sm font-medium text-white"
          >
            <Upload />
            {t("Upload invoices")}
          </button>
        </div>

        <section aria-label={t("Invoices")} className="rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[rgba(23,23,23,0.10)] px-3 max-[720px]:pb-3">
          <div role="group" aria-label={t("Saved views")} className="flex flex-wrap gap-x-1">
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
                  {t(label)}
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
              {t("Group by vendor")}
            </button>
            <button type="button" onClick={exportCsv} disabled={view !== "normal"} className={`${BTN_S_SM} disabled:cursor-not-allowed disabled:text-subtle`}>
              <Download />
              {t("Export CSV")}
            </button>
            <div className="relative w-[300px] max-w-full">
              <label htmlFor="q" className="absolute size-px overflow-hidden [clip:rect(0_0_0_0)]">
                {t("Search")}
              </label>
              <Search stroke="#525252" className="absolute top-2.5 left-3" />
              <input
                id="q"
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("Search vendor, number or amount")}
                autoComplete="off"
                className="box-border h-9 w-full rounded-lg border border-[#d4d4d4] bg-surface pr-3 pl-9 text-sm text-ink"
              />
            </div>
          </div>

          {anySelected && (
            <div
              role="region"
              aria-label={t("Bulk actions")}
              className={`${RISE} starting:translate-y-2 mx-4 mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-[rgba(23,23,23,0.10)] bg-hover py-2.5 pr-3 pl-4`}
            >
              <span className="num text-sm font-medium text-ink">{t("{n} selected", { n: selCount })}</span>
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
                {selCount === 1 ? t("Release 1 payment") : t("Release {n} payments", { n: selCount })}
              </button>
              <button type="button" onClick={exportCsv} className={BTN_S_SM}>
                <Download />
                {t("Export CSV")}
              </button>
              <span id="rel-why" className="text-[13px] leading-5 text-review">
                {canRelease ? "" : why.join(" · ")}
              </span>
              <button type="button" onClick={() => setSel({})} className={`${LINK_BTN} ml-auto`}>
                {t("Clear selection")}
              </button>
            </div>
          )}

          {view === "error" && (
            <div role="alert" className="m-4 flex flex-wrap items-start gap-4 border border-stop-line bg-stop-bg p-6">
              <DbOff size={20} stroke="#b42318" className="mt-0.5 flex-none" />
              <div className="min-w-0 flex-[1_1_420px]">
                <h2 className="m-0 text-base leading-6 font-medium text-ink">{t("Can’t reach the company database")}</h2>
                <p className="m-0 mt-1 max-w-[680px] text-sm leading-[22px] text-body">
                  {t(
                    "Invoices are still being read, but the checks against vendor master, bank details, past payments and purchase orders can’t run. Decisions are paused, so nothing is released on a partial check.",
                  )}
                </p>
                <p className="mono m-0 mt-2 text-xs leading-[18px] text-muted">
                  erp-db-01.internal:5432 · {t("connection refused")} · {t("last good sync {time}", { time: "09:31:12" })}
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
                    {t("Retry")}
                  </button>
                  <button
                    type="button"
                    onClick={() => showToast(t("IT on-call notified · ticket {ticket}", { ticket: "OPS-4412" }))}
                    className="btn-s min-h-11 rounded-lg border border-[#d4d4d4] bg-surface px-5 text-sm font-medium text-body"
                  >
                    {t("Tell IT")}
                  </button>
                </div>
              </div>
            </div>
          )}

          {view === "empty" && (
            <div className="flex flex-col items-center gap-2 px-6 pt-16 pb-[72px] text-center">
              <InboxTray size={40} stroke="#166534" />
              <h2 className="m-0 mt-2 text-xl leading-7 font-medium text-ink">{t("Inbox zero")}</h2>
              <p className="m-0 max-w-[460px] text-sm leading-[22px] text-muted">
                {t("Every invoice has a decision.")}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <Link
                  href={routes.audit}
                  className="btn-s box-border inline-flex min-h-11 items-center rounded-lg border border-[#d4d4d4] bg-surface px-5 text-sm font-medium text-body no-underline"
                >
                  {t("See today’s audit log")}
                </Link>
              </div>
            </div>
          )}

          {showTable && (
            <>
              <InvoiceTable rows={rows} loading={loading} sort={sort} onSort={onSort} selected={sel} grouped={grouped} />
              {view === "normal" && rows.length > 0 && (
                <div className="px-4 pb-2">
                  <RiskLegend />
                </div>
              )}

              {view === "normal" && rows.length === 0 && (
                <div role="status" className="border-t border-[rgba(23,23,23,0.06)] px-6 py-12 text-center">
                  <p className="m-0 text-base leading-6 font-medium text-ink">
                    {filtersActive ? t("No invoices match.") : t(TAB_EMPTY[tabNow])}
                  </p>
                  <p className="m-0 mt-1 text-sm leading-5 text-muted">
                    {filtersActive ? t("Try a shorter search.") : t("Switch views, or change the data set in Settings.")}
                  </p>
                  {filtersActive && (
                    <button
                      type="button"
                      onClick={() => setQ("")}
                      className="btn-s mt-4 min-h-9 rounded-lg border border-[#d4d4d4] bg-surface px-4 text-sm font-medium text-body"
                    >
                      {t("Clear search")}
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

      {exporting && (
        <ExportDialog
          all={all}
          shown={list}
          selected={selected}
          ds={ds}
          tabLabel={t(tabs.find(([k]) => k === tabNow)?.[1] ?? "All")}
          search={q.trim()}
          onCancel={() => setExporting(false)}
          onExported={onExported}
        />
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <UploadDialog />
    </>
  );
}

