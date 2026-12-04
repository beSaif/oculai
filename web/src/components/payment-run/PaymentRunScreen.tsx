"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { RUN_BASE, RUN_HELD, RUN_WAIT, type RunRow } from "@/data/payment-run";
import { fmt } from "@/lib/format";
import motion from "./motion.module.css";

type View = "normal" | "empty" | "loading" | "error";
const VIEWS: View[] = ["normal", "empty", "loading", "error"];
type Stage = "draft" | "approved" | "exported";

const GRID = "grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_110px_130px_150px] gap-3";
const CARD = "rounded-lg border border-line bg-surface";
const H2 = "m-0 text-base leading-6 font-medium text-ink";
const SUB = "m-0 mt-0.5 text-[13px] leading-[18px] text-muted";
const TH = "border-b border-line px-3 py-2 text-xs leading-4 font-medium whitespace-nowrap text-muted";
const TD = "border-b border-[rgba(23,23,23,0.06)] px-3 py-2.5 align-top text-[13px] leading-[18px] text-body";
const BIG_BTN =
  "box-border inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium no-underline";

function Rows({ rows, isIn, locked, added, onToggle }: {
  rows: RunRow[];
  isIn: boolean;
  locked: boolean;
  added: Record<string, boolean>;
  onToggle: (id: string) => void;
}) {
  return rows.map((r) => (
    <div key={r.id} className={`${GRID} items-center border-t border-[rgba(23,23,23,0.06)] px-5 py-2.5 text-[13px] leading-[18px]`}>
      <span className="min-w-0">
        <span className="font-medium text-ink">{r.vendor}</span>
        <br />
        <span className="text-muted">
          {r.no} · {r.note}
        </span>
      </span>
      <span className="mono text-xs text-body">{r.iban}</span>
      <span>{r.due}</span>
      <span className="num text-right font-medium text-ink">
        {r.cur} {fmt(r.n)}
      </span>
      <span className="text-right">
        {isIn ? (
          !!added[r.id] &&
          !locked && (
            <button
              onClick={() => onToggle(r.id)}
              className="btn-s min-h-8 rounded-lg border border-[rgba(23,23,23,0.16)] bg-surface px-2.5 text-xs text-ink"
            >
              Take out
            </button>
          )
        ) : (
          <button
            onClick={() => onToggle(r.id)}
            className="btn-p min-h-8 rounded-lg border border-ink bg-ink px-3 text-xs font-medium text-white"
          >
            Release and add
          </button>
        )}
      </span>
    </div>
  ));
}

function SkRows() {
  return [0, 1].map((i) => (
    <div key={i} className={`${GRID} items-center border-t border-[rgba(23,23,23,0.06)] px-5 py-3.5`}>
      <span className="sk block h-3 w-3/4" />
      <span className="sk block h-3 w-4/5" />
      <span className="sk block h-3 w-16" />
      <span className="sk ml-auto block h-3 w-20" />
      <span />
    </div>
  ));
}

/** The payment run (PaymentRun.dc.html). */
export function PaymentRunScreen() {
  const params = useSearchParams();
  const raw = params.get("view") as View | null;
  const propView: View = raw && VIEWS.includes(raw) ? raw : "normal";

  const [stage, setStage] = useState<Stage>("draft");
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const [retry, setRetry] = useState<"loading" | "done" | null>(null);

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    const t = timers.current;
    return () => t.forEach(clearTimeout);
  }, []);

  let view = propView;
  if (view === "error" && retry === "loading") view = "loading";
  if (view === "error" && retry === "done") view = "normal";
  const loading = view === "loading";
  const noData = view === "empty" || view === "error" || loading;

  const locked = stage !== "draft";
  const base = noData ? [] : RUN_BASE;
  const wait = noData ? [] : RUN_WAIT;
  const held = noData ? [] : RUN_HELD;
  const inList = base.concat(wait.filter((w) => added[w.id]));
  const waitList = wait.filter((w) => !added[w.id]);
  const toggle = (id: string) => {
    if (locked) return;
    setAdded((a) => {
      const n = { ...a };
      if (n[id]) delete n[id];
      else n[id] = true;
      return n;
    });
  };

  const chf = inList.filter((r) => r.cur === "CHF").reduce((s, r) => s + r.n, 0);
  const eur = inList.filter((r) => r.cur === "EUR").reduce((s, r) => s + r.n, 0);
  const ST = { draft: 0, approved: 1, exported: 2 }[stage];

  const xml = [
    '<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09">',
    " <CstmrCdtTrfInitn>",
    "  <GrpHdr>",
    "   <MsgId>TPNP-20261204-1400</MsgId>",
    `   <NbOfTxs>${inList.length}</NbOfTxs>`,
    `   <CtrlSum>${(chf + eur).toFixed(2)}</CtrlSum>`,
    "  </GrpHdr>",
  ]
    .concat(
      inList
        .slice(0, 3)
        .map(
          (r) =>
            `  <CdtTrfTxInf><Amt><InstdAmt Ccy="${r.cur}">${r.n.toFixed(2)}</InstdAmt></Amt><Cdtr><Nm>${r.vendor}</Nm></Cdtr><CdtrAcct><Id><IBAN>${r.iban.replace(/ /g, "")}</IBAN></Id></CdtrAcct></CdtTrfTxInf>`,
        ),
    )
    .concat(inList.length > 3 ? ["  …"] : [])
    .concat([" </CstmrCdtTrfInitn>", "</Document>"])
    .join("\n");

  const eyes =
    stage === "draft"
      ? "You prepared this run, so Lea M. (AP lead) has to approve it. You cannot approve your own run."
      : stage === "approved"
        ? "Approved by Lea M. at 13:58. The list is locked; changes start a new run."
        : "Prepared by Saif K., approved by Lea M., exported by Saif K. at 14:00.";
  const nextLabel =
    stage === "draft" ? "Send to Lea M. for approval" : stage === "approved" ? "Export pain.001 file" : "Exported";

  const count = loading ? "–" : String(inList.length);

  return (
    <main className="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 max-[720px]:px-4">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">Payment run</h1>
        </div>
        <div role="list" aria-label="Run steps" className="flex flex-wrap gap-2 text-[13px]">
          {["1 Prepare", "2 Approve", "3 Export"].map((label, i) => (
            <span
              key={label}
              role="listitem"
              className={`rounded-lg px-2.5 py-1 ${
                i < ST ? "bg-pay-bg text-pay" : i === ST ? "bg-ink text-white" : "bg-hover text-muted"
              }`}
            >
              {label}
            </span>
          ))}
        </div>
      </div>

      {view === "error" && (
        <div role="alert" className="mb-4 flex flex-wrap items-start gap-4 border border-stop-line bg-stop-bg p-6">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#b42318" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
            <ellipse cx="12" cy="5" rx="8" ry="3" />
            <path d="M4 5v6c0 1.66 3.58 3 8 3" />
            <path d="M4 11v6c0 1.66 3.58 3 8 3" />
            <path d="M20 5v5" />
            <path d="m16 16 5 5" />
            <path d="m21 16-5 5" />
          </svg>
          <div className="min-w-0 flex-[1_1_420px]">
            <h2 className={H2}>Can’t load the payment run</h2>
            <p className="m-0 mt-1 max-w-[680px] text-sm leading-[22px] text-body">
              The vendor records can’t be reached, so IBANs can’t be re-checked. Nothing goes to the bank until they can.
            </p>
            <button
              onClick={() => {
                setRetry("loading");
                timers.current.push(setTimeout(() => setRetry("done"), 900));
              }}
              className="btn-p mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg border-0 bg-ink px-5 text-sm font-medium text-white"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[2_1_720px] flex-col gap-4">
          <section aria-labelledby="h-in" className={CARD}>
            <div className="flex justify-between gap-3 px-5 pt-4 pb-2">
              <h2 id="h-in" className={H2}>
                In this run <span className="mono text-[13px] text-muted">{count}</span>
              </h2>
              <span className="text-[13px] text-muted">IBANs re-checked against vendor records at 13:55</span>
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-[700px]">
                <div className={`${GRID} px-5 py-2 text-xs font-medium text-muted`}>
                  <span>Vendor and invoice</span>
                  <span>To account</span>
                  <span>Due</span>
                  <span className="text-right">Amount</span>
                  <span />
                </div>
                {loading ? (
                  <SkRows />
                ) : (
                  <Rows rows={inList} isIn locked={locked} added={added} onToggle={toggle} />
                )}
                {!loading && inList.length === 0 && (
                  <p className="m-0 border-t border-[rgba(23,23,23,0.06)] px-5 pt-3 pb-4 text-[13px] text-muted">
                    No released invoices yet. Release invoices in the inbox to add them to this run.
                  </p>
                )}
              </div>
            </div>
          </section>

          <section aria-labelledby="h-wait" className={CARD}>
            <div className="px-5 pt-4 pb-2">
              <h2 id="h-wait" className={H2}>
                Recommended Pay, not released yet{" "}
                <span className="mono text-[13px] text-muted">{loading ? "–" : waitList.length}</span>
              </h2>
              <p className={SUB}>All checks pass. Releasing adds them to this run and writes a line in the audit log.</p>
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-[700px]">
                {loading ? (
                  <SkRows />
                ) : (
                  <Rows rows={waitList} isIn={false} locked={locked} added={added} onToggle={toggle} />
                )}
                {!loading && waitList.length === 0 && (
                  <p className="m-0 px-5 pt-3 pb-4 text-[13px] text-muted">Everything recommended Pay is in the run.</p>
                )}
              </div>
            </div>
          </section>

          <section aria-labelledby="h-held" className={CARD}>
            <div className="px-5 pt-4 pb-2">
              <h2 id="h-held" className={H2}>
                Held back <span className="mono text-[13px] text-muted">{loading ? "–" : held.length}</span>
              </h2>
              <p className={SUB}>These can&apos;t be added here. Each one needs a decision in its invoice first.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse tabular-nums">
                <thead>
                  <tr>
                    <th scope="col" className={`${TH} text-left`}>Vendor</th>
                    <th scope="col" className={`${TH} text-right`}>Amount</th>
                    <th scope="col" className={`${TH} text-left`}>Why it is held</th>
                    <th scope="col" className={`${TH} text-right`} />
                  </tr>
                </thead>
                <tbody>
                  {held.map((h) => (
                    <tr key={h.label}>
                      <td className={`${TD} text-left`}>{h.label}</td>
                      <td className={`${TD} text-right`}>{h.amount}</td>
                      <td className={`${TD} text-left`}>{h.why}</td>
                      <td className={`${TD} text-right`}>
                        <Link href={h.href} className="text-ink underline hover:text-black">
                          {h.link}
                        </Link>
                      </td>
                    </tr>
                  ))}
                  {loading &&
                    [0, 1, 2].map((i) => (
                      <tr key={i}>
                        <td className={TD}><span className="sk block h-3 w-48" /></td>
                        <td className={TD}><span className="sk ml-auto block h-3 w-20" /></td>
                        <td className={TD}><span className="sk block h-3 w-56" /></td>
                        <td className={TD} />
                      </tr>
                    ))}
                  {!loading && held.length === 0 && (
                    <tr>
                      <td colSpan={4} className={`${TD} text-muted`}>Nothing held back.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="h-2" />
          </section>
        </div>

        <aside aria-labelledby="h-sum" className="flex min-w-0 flex-[1_1_380px] flex-col gap-4">
          <section className={`${CARD} p-5`}>
            <h2 id="h-sum" className={H2}>
              Run summary
            </h2>
            <dl className="m-0 mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px]">
              <dt className="text-muted">Execution date</dt>
              <dd className="m-0">Fri 4 Dec 2026</dd>
              <dt className="text-muted">From account</dt>
              <dd className="m-0">
                Basler Werkstoffe AG · UBS
                <br />
                <span className="mono text-xs">CH12 0023 3233 9876 5432 1</span>
              </dd>
              <dt className="text-muted">Payments</dt>
              <dd className="num m-0">{count}</dd>
              <dt className="text-muted">CHF total</dt>
              <dd className="num m-0 text-lg font-medium text-ink">{loading ? "–" : `CHF ${fmt(chf)}`}</dd>
              <dt className="text-muted">EUR total</dt>
              <dd className="num m-0 font-medium text-ink">{loading ? "–" : eur ? `EUR ${fmt(eur)}` : "none"}</dd>
            </dl>
            <div className="mt-4 rounded-lg bg-page p-3 text-[13px] leading-[19px]">
              <b className="font-medium">Four eyes.</b> {eyes}
            </div>
            <div className="mt-4 flex flex-col gap-2">
              <button
                onClick={() => setStage(stage === "draft" ? "approved" : "exported")}
                disabled={noData || inList.length === 0}
                className={`btn-p ${BIG_BTN} border border-ink bg-ink text-white disabled:cursor-not-allowed disabled:opacity-50`}
              >
                {nextLabel}
              </button>
              {stage !== "draft" && (
                <button
                  onClick={() => setStage("draft")}
                  className={`btn-s ${BIG_BTN} border border-[rgba(23,23,23,0.16)] bg-surface text-ink`}
                >
                  Start over
                </button>
              )}
            </div>
          </section>

          {stage === "exported" && (
            <section aria-label="Bank file" className={`${motion.rise} ${CARD} p-5`}>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className={H2}>Bank file</h2>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-pay-bg px-2 py-0.5 text-xs leading-4 font-medium whitespace-nowrap text-pay">
                  ISO 20022
                </span>
              </div>
              <p className="m-0 mt-1.5 mb-2.5 text-[13px] text-body">
                <span className="mono">pain.001.001.09_20261204_1400.xml</span> · {inList.length} payments · SHA-256{" "}
                <span className="mono">8f3a…c21e</span>. Upload it in UBS e-banking. The run is logged and locked.
              </p>
              <pre className="mono m-0 max-h-[260px] overflow-auto rounded-lg bg-ink p-3 text-[11px] leading-4 text-[#e5e5e5]">
                {xml}
              </pre>
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}
