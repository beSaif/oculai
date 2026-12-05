"use client";

import Link from "next/link";
import { useState } from "react";
import { useDataset, type LogEvent } from "@/lib/dataset-store";
import { findDoc, sourceLabel, viewOf } from "@/lib/dataset";
import { routes } from "@/lib/routes";
import { AuditEventRow } from "./AuditEventRow";
import { Clock, EmptyDoc } from "./icons";
import { AUDIT_KINDS, kindOf, type AuditKind } from "./model";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const BTN_S = "rounded-lg border border-[#d4d4d4] bg-surface text-sm font-medium text-body hover:bg-hover";
const LINK_BTN = "lnk min-h-9 border-0 bg-transparent px-2 text-sm font-medium";
const LABEL = "text-[13px] leading-4 font-medium text-body";

/** Local calendar day of an ISO time, as YYYY-MM-DD (sorts like a date). */
function dayKey(t: string): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function dayLabel(k: string): string {
  const [y, m, d] = k.split("-").map(Number);
  return `${WD[new Date(y, m - 1, d).getDay()]}, ${d} ${MONTHS[m - 1]} ${y}`;
}

/** The audit log: what the person did to the invoices in this browser session. */
export function AuditScreen() {
  const S = useDataset();
  const [kinds, setKinds] = useState<AuditKind[]>([]);
  const [newest, setNewest] = useState(true);

  const all = S.log.map((e, i) => ({ e, key: `${i}` }));
  const filtersActive = kinds.length > 0;
  let list = all.filter(({ e }) => !kinds.length || kinds.includes(kindOf(e)));
  if (newest) list = list.slice().reverse();

  const order: string[] = [];
  const byDay: Record<string, { e: LogEvent; key: string }[]> = {};
  for (const x of list) {
    const k = dayKey(x.e.t);
    if (!byDay[k]) {
      byDay[k] = [];
      order.push(k);
    }
    byDay[k].push(x);
  }

  // Vendor · number as the invoice reads now, corrections included.
  const invoiceOf = (id: string) => {
    const hit = findDoc(id);
    if (!hit) return { label: id, note: null };
    const f = viewOf(hit.rec, hit.split, S.edits[id]).flat;
    return {
      label: `${f.name ?? "No vendor name"} · ${f.number ?? "no number"}`,
      note: hit.split === S.source ? null : sourceLabel(hit.split),
    };
  };

  const isEmpty = all.length === 0;

  return (
    <main className="mx-auto box-border flex max-w-[1520px] flex-col gap-4 px-8 pt-6 pb-12 max-[720px]:p-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">Audit log</h1>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface px-4 py-3">
        <Clock size={20} stroke="#262626" className="flex-none" />
        <p className="m-0 flex-[1_1_360px] text-sm leading-5 text-body">
          Every release, block, reopen and correction is written here, with who made it. The log lives in memory for this browser
          session: reloading or closing the page clears it.
        </p>
        <span role="status" className="num text-[13px] leading-5 text-muted">
          {all.length} {all.length === 1 ? "entry" : "entries"} this session
        </span>
      </div>

      <section aria-label="Entries" className="rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface">
        {isEmpty ? (
          <div className="flex flex-col items-center gap-2 px-6 pt-16 pb-[72px] text-center">
            <EmptyDoc size={40} stroke="#525252" />
            <h2 className="m-0 mt-2 text-xl leading-7 font-medium text-ink">Nothing done in this session yet</h2>
            <p className="m-0 max-w-[480px] text-sm leading-[22px] text-muted">
              When you release, block or reopen an invoice, or correct a value read from it, it shows up here with the time,
              who did it and the invoice.
            </p>
            <Link
              href={routes.inbox}
              className="btn-p mt-4 box-border inline-flex min-h-11 items-center rounded-lg border-0 bg-ink px-5 text-sm font-medium text-white"
            >
              Go to the inbox
            </Link>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-x-4 gap-y-3 border-b border-[rgba(23,23,23,0.10)] p-4">
              <div role="group" aria-labelledby="kinds-l" className="flex min-w-0 flex-[1_1_520px] flex-col gap-1">
                <span id="kinds-l" className={LABEL}>
                  What happened
                </span>
                <div className="flex flex-wrap gap-1">
                  {AUDIT_KINDS.map(([key, label]) => {
                    const on = kinds.includes(key);
                    return (
                      <button
                        key={key}
                        onClick={() => setKinds((t) => (on ? t.filter((x) => x !== key) : t.concat(key)))}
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
                <button onClick={() => setKinds([])} className="lnk h-9 border-0 bg-transparent px-1 text-sm font-medium">
                  Clear filters
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[rgba(23,23,23,0.10)] px-4 py-2">
              <span className="num text-[13px] text-muted" role="status">
                Showing {list.length} of {all.length} entries
              </span>
              <button onClick={() => setNewest((n) => !n)} className={LINK_BTN}>
                {newest ? "Newest first" : "Oldest first"}
              </button>
            </div>

            {list.length === 0 && (
              <div role="status" className="px-6 py-12 text-center">
                <p className="m-0 text-base leading-6 font-medium text-ink">No entries match these filters.</p>
                <p className="m-0 mt-1 text-sm leading-5 text-muted">Pick other kinds of event.</p>
                <button onClick={() => setKinds([])} className={`${BTN_S} mt-4 min-h-9 px-4`}>
                  Clear filters
                </button>
              </div>
            )}

            {order.map((k) => {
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
                    {evs.map(({ e, key }) => (
                      <AuditEventRow key={key} e={e} invoice={invoiceOf(e.id)} />
                    ))}
                  </ol>
                </div>
              );
            })}

            <p className="m-0 border-t border-[rgba(23,23,23,0.10)] px-4 py-3 text-[13px] leading-5 text-muted">
              Times are your computer’s local time. Invoices show their vendor and number as they read now, with your
              corrections.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
