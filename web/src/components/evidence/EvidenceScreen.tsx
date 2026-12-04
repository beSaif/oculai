"use client";

import Link from "next/link";
import { useState } from "react";
import { EVIDENCE_VIEWS, VERDICT_TAGS, type EvidenceView } from "@/data/evidence";
import { routes } from "@/lib/routes";
import type { Invoice } from "@/lib/types";
import { ChangesPanel, HiddenScanPanel, HistoryPanel, QrPanel } from "./EvidencePanels";
import { CARD, H2, RedTag } from "./icons";
import { InvoicePaper } from "./InvoicePaper";
import m from "./motion.module.css";

const BTN =
  "box-border inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium no-underline";
const BTN_S = `btn-s ${BTN} border border-solid border-[rgba(23,23,23,0.16)] bg-white text-ink`;

export function EvidenceScreen({ invoice }: { invoice: Invoice }) {
  const [view, setView] = useState<EvidenceView>("recv");
  const [packed, setPacked] = useState(false);
  const [reported, setReported] = useState(false);
  const title = `${invoice.vendor} · ${invoice.number}`;

  return (
    <main className="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 max-[720px]:px-4">
      <nav aria-label="Breadcrumb" className="mb-2 text-[13px] text-muted">
        <Link className="lnk text-muted hover:text-black" href={routes.inbox}>
          Inbox
        </Link>{" "}
        /{" "}
        <Link className="lnk text-muted hover:text-black" href={routes.invoice(invoice.id)}>
          {title}
        </Link>{" "}
        / <span className="text-ink">Document evidence</span>
      </nav>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">
            Document evidence <span className="text-subtle">· {title}</span>
          </h1>
          <p className="mt-0.5 mb-0 text-[13px] leading-[18px] text-muted">
            Received 3 Dec 2026, 16:44 by email · <span className="mono">{invoice.file}</span> · CHF 6&apos;215.00 ·
            blocked 3 Dec by Saif K., confirmed by Lea M.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={routes.invoice(invoice.id)} className={BTN_S}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="m15 18-6-6 6-6" />
            </svg>
            Back to invoice
          </Link>
          <button
            type="button"
            onClick={() => setPacked(true)}
            className={`btn-p ${BTN} border border-solid border-ink bg-ink text-white`}
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <path d="m7 10 5 5 5-5" />
              <path d="M12 15V3" />
            </svg>
            {packed ? "evidence_22871.zip ready" : "Download evidence pack"}
          </button>
        </div>
      </div>

      <section
        aria-label="Verdict"
        className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-[#b4231829] bg-stop-bg px-5 py-4 text-stop"
      >
        <div className="flex flex-[1_1_360px] items-center gap-2.5">
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="flex-none">
            <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
            <path d="M12 9v4" />
            <path d="M12 17h.01" />
          </svg>
          <div>
            <div className="text-lg leading-6 font-medium">Don&apos;t pay. This PDF was changed after the supplier issued it.</div>
            <div className="text-[13px] text-body">
              Three independent signs point the same way. Any one of them is enough to block.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {VERDICT_TAGS.map((t) => (
            <RedTag key={t}>{t}</RedTag>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-start gap-6">
        <section aria-label="Document" className="flex min-w-0 flex-[1_1_560px] flex-col gap-3">
          <div role="radiogroup" aria-label="Show the document" className="flex flex-wrap gap-1 self-start rounded-[10px] bg-hover p-1">
            {EVIDENCE_VIEWS.map(([id, label]) => {
              const on = view === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setView(id)}
                  className={`min-h-9 rounded-lg border-0 px-3.5 text-[13px] font-medium ${
                    on ? "bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "bg-transparent text-muted"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <InvoicePaper view={view} />
          <div aria-label="Legend" className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="h-2.5 w-[18px] rounded-[2px] bg-[#fde68a]" />
              Read by OCR
            </span>
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="box-border h-2.5 w-[18px] rounded-[6px_4px_7px_5px] border-[1.5px] border-stop" />
              Where the evidence is
            </span>
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="box-border h-2.5 w-[18px] border-[1.5px] border-dashed border-stop" />
              Hidden text, shown here only
            </span>
          </div>
        </section>

        <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-4">
          <HistoryPanel />
          <ChangesPanel />
          <HiddenScanPanel />
          <QrPanel />

          <section aria-labelledby="h-next" className={`${CARD} py-4`}>
            <h2 id="h-next" className={H2}>
              What happens next
            </h2>
            <p className="mt-2 mb-0 text-sm leading-[21px] text-body">
              Blocked and with the AP lead since 3 Dec. Call Nadia Favre on <span className="mono">+41 21 555 90 30</span>{" "}
              (from the vendor record, not the PDF) and ask for a corrected invoice straight from their billing software.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => setReported(true)} className={BTN_S}>
                {reported ? "Reported to IT security" : "Report to IT security"}
              </button>
              <Link href={routes.audit} className={BTN_S}>
                See it in the audit log
              </Link>
            </div>
            {reported && (
              <p className={`${m.rise} mt-2.5 mb-0 text-[13px] text-pay`}>
                Sent to IT security with the evidence pack. Ticket SEC-2291. Logged in the audit trail.
              </p>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
