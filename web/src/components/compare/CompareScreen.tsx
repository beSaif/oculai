"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  COMPARE_TABS,
  DUP_FIELDS,
  PO_LINES,
  PO_OPTIONS,
  PO_TOTAL,
  type CompareTab,
  type PoOption,
} from "@/data/compare";
import { routes } from "@/lib/routes";
import { PaperInvoice } from "./PaperInvoice";

const PILL_P =
  "box-border inline-flex min-h-10 items-center justify-center gap-2 rounded-[8px] border border-ink bg-ink px-4 text-[14px] font-medium text-white no-underline hover:bg-[#2a2a2a]! active:bg-black!";
const PILL_S =
  "box-border inline-flex min-h-10 items-center justify-center gap-2 rounded-[8px] border border-[rgba(23,23,23,0.16)] bg-white px-4 text-[14px] font-medium text-ink no-underline hover:border-muted! hover:bg-hover!";
const RISE =
  "motion-safe:animate-[crise_360ms_cubic-bezier(0.22,1,0.36,1)_both]";
const KEYFRAMES = "@keyframes crise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}";

const TH = "border-b border-line px-3 py-2 text-[12px] leading-4 font-medium whitespace-nowrap text-muted";
const TD = "border-b border-[rgba(23,23,23,0.06)] px-3 py-2.5 align-top text-[13px] leading-[18px] text-body";
const H2 = "m-0 text-[16px] leading-6 font-medium text-ink";

function Tick() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#166534" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function Hl({ children }: { children: ReactNode }) {
  return <span className="rounded-[2px] bg-[#fde68a] px-[2px] py-0">{children}</span>;
}

function Recommendation({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="min-w-0 flex-[1_1_360px] rounded-[12px] border border-[#b4231829] bg-stop-bg p-5"
    >
      <div className="text-[12px] text-body">Recommendation</div>
      <div id={id} className="text-[24px] leading-[30px] font-medium text-stop">
        {title}
      </div>
      {children}
    </section>
  );
}

export function CompareScreen({ initialTab }: { initialTab: CompareTab }) {
  const params = useSearchParams();
  const qTab = params.get("tab");
  const propTab: CompareTab = qTab === "dup" || qTab === "po" ? qTab : initialTab;
  const [tab, setTab] = useState<CompareTab | null>(null);
  const [sent, setSent] = useState(false);
  const [closed, setClosed] = useState(false);
  const [opt, setOpt] = useState<PoOption>("credit");
  const [poDone, setPoDone] = useState(false);

  const T = tab || propTab;
  const cur = COMPARE_TABS.find((t) => t.id === T) ?? COMPARE_TABS[0];
  const invoiceHref = routes.invoice(cur.invoiceId);
  const option = PO_OPTIONS.find((o) => o.id === opt) ?? PO_OPTIONS[0];

  return (
    <main className="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 leading-5 max-[720px]:px-4">
      <style>{KEYFRAMES}</style>
      <nav aria-label="Breadcrumb" className="mb-2 text-[13px] text-muted">
        <Link className="lnk text-muted hover:text-black" href={routes.inbox}>
          Inbox
        </Link>{" "}
        /{" "}
        <Link className="lnk text-muted hover:text-black" href={invoiceHref}>
          {cur.crumb}
        </Link>{" "}
        / <span className="text-ink">Side by side</span>
      </nav>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">Side by side</h1>
        </div>
        <Link className={PILL_S} href={invoiceHref}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m15 18-6-6 6-6" />
          </svg>
          Back to invoice
        </Link>
      </div>
      <div role="tablist" aria-label="Which check" className="mb-5 flex flex-wrap gap-1 border-b border-line">
        {COMPARE_TABS.map((t) => {
          const on = T === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setTab(t.id)}
              className={`-mb-px min-h-11 border-0 bg-transparent px-3 text-[14px] ${
                on ? "font-medium text-ink shadow-[inset_0_-2px_0_#171717]" : "text-muted"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {T === "dup" && (
        <>
          <div className="flex flex-wrap gap-6">
            <section aria-label="Invoice received today" className="flex min-w-0 flex-[1_1_420px] flex-col gap-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className={H2}>Received today</h2>
                <span className="mono text-[12px] text-muted">scan_0093.png · 4 Dec, 08:20</span>
              </div>
              <PaperInvoice
                overlay={
                  <div
                    aria-label="Handwritten note"
                    className="absolute right-[18px] bottom-[54px] rotate-[-8deg] font-['Segoe_Script','Bradley_Hand',cursive] text-[18px] text-[#1d4ed8]"
                  >
                    2° sollecito!
                  </div>
                }
              />
            </section>
            <section aria-label="Invoice already paid" className="flex min-w-0 flex-[1_1_420px] flex-col gap-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className={H2}>Already paid on 12 Nov</h2>
                <span className="mono text-[12px] text-muted">scan_0071.pdf · 5 Nov, 10:02</span>
              </div>
              <PaperInvoice
                overlay={
                  <div
                    aria-label="Paid stamp"
                    className="mono absolute top-[92px] right-5 rotate-[-6deg] border-2 border-pay px-2.5 py-[2px] text-[13px] tracking-[0.04em] text-pay opacity-85"
                  >
                    PAID 12.11.2026 · P-55120
                  </div>
                }
              />
            </section>
          </div>
          <div className="mt-5 flex flex-wrap items-start gap-6">
            <section
              aria-labelledby="h-dupt"
              className="min-w-0 flex-[2_1_560px] rounded-[8px] border border-line bg-white px-5 pt-4 pb-2"
            >
              <h2 id="h-dupt" className={H2}>
                Field by field
              </h2>
              <div className="overflow-x-auto">
                <table className="num w-full border-collapse">
                  <thead>
                    <tr>
                      <th scope="col" className={`${TH} text-left`}>Field</th>
                      <th scope="col" className={`${TH} text-left`}>Today</th>
                      <th scope="col" className={`${TH} text-left`}>Paid 12 Nov</th>
                      <th scope="col" className={`${TH} text-left`}>Same?</th>
                    </tr>
                  </thead>
                  <tbody>
                    {DUP_FIELDS.map((r) => (
                      <tr key={r.field}>
                        <td className={`${TD} text-left`}>{r.field}</td>
                        <td className={`${TD} text-left`}>
                          {r.todayNote ? <span className="text-review">{r.today}</span> : r.today}
                        </td>
                        <td className={`${TD} text-left`}>{r.paid}</td>
                        <td className={`${TD} text-left`}>
                          {r.same ? <span className="text-[12px] text-muted">{r.same}</span> : <Tick />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <Recommendation id="h-dupv" title="Don't pay">
              <p className="mt-2 mb-0 text-[14px] leading-[21px] text-body">
                The same invoice came back as a reminder. It was paid on 12 Nov (payment P-55120, released by M.
                Keller). Paying again would send CHF 980.00 twice.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className={PILL_P} onClick={() => setSent(true)}>
                  {sent ? "Reply sent" : "Reply to supplier"}
                </button>
                <button type="button" className={PILL_S} onClick={() => setClosed(true)}>
                  {closed ? "Closed as duplicate" : "Close as duplicate"}
                </button>
              </div>
              {sent && (
                <p className={`mt-2.5 mb-0 text-[13px] text-body ${RISE}`}>
                  Sent to Luca Bernasconi in Italian, with the payment reference P-55120. Logged in the audit trail.
                </p>
              )}
            </Recommendation>
          </div>
        </>
      )}

      {T === "po" && (
        <div className="flex flex-wrap items-start gap-6">
          <section
            aria-labelledby="h-pot"
            className="min-w-0 flex-[2_1_640px] rounded-[8px] border border-line bg-white px-5 pt-4 pb-2"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="h-pot" className={H2}>
                Invoice 2026-3307 against PO-88054
              </h2>
              <span className="text-[12px] text-muted">
                PO approved 18 Nov by L. Brunner, HR · cost centre 4100 · amounts incl. VAT
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="num w-full border-collapse">
                <thead>
                  <tr>
                    <th scope="col" className={`${TH} text-left`}>Line</th>
                    <th scope="col" className={`${TH} text-left`}>Ordered</th>
                    <th scope="col" className={`${TH} text-right`}>PO amount</th>
                    <th scope="col" className={`${TH} text-right`}>Invoiced</th>
                    <th scope="col" className={`${TH} text-right`}>Difference</th>
                  </tr>
                </thead>
                <tbody>
                  {PO_LINES.map(([line, ordered, po, inv, diff]) => (
                    <tr key={line}>
                      <td className={`${TD} text-left`}>{line}</td>
                      <td className={`${TD} text-left`}>{ordered}</td>
                      <td className={`${TD} text-right`}>{po}</td>
                      <td className={`${TD} text-right`}>
                        <Hl>{inv}</Hl>
                      </td>
                      <td className={`${TD} text-right`}>
                        <span className="text-stop">{diff}</span>
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-page">
                    <td className={`${TD} text-left`}>
                      <b className="font-medium">Total</b>
                    </td>
                    <td className={`${TD} text-left`} />
                    <td className={`${TD} text-right`}>
                      <b className="font-medium">{PO_TOTAL.po}</b>
                    </td>
                    <td className={`${TD} text-right`}>
                      <b className="font-medium">{PO_TOTAL.invoiced}</b>
                    </td>
                    <td className={`${TD} text-right`}>
                      <b className="font-medium text-stop">{PO_TOTAL.diff}</b>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 py-3 text-[13px] text-body">
              <span>
                <b className="font-medium">Every line is exactly 18% higher.</b> That looks like a new price list, not
                extra work.
              </span>
              <span className="text-muted">Your tolerance is 2% (Settings).</span>
            </div>
            <div className="mb-2 rounded-[8px] bg-review-bg px-3 py-2.5 text-[13px] text-review">
              Read from a phone photo: invoice date (0.82) and due date (0.78) are below 0.85. Confirm them on the
              invoice before you pay any part.
            </div>
          </section>
          <Recommendation id="h-pov" title="Don't pay yet">
            <p className="mt-2 mb-0 text-[14px] leading-[21px] text-body">
              CHF 540.00 over the approved PO. Pick one way to settle it:
            </p>
            <div role="radiogroup" aria-label="How to settle" className="mt-3 flex flex-col gap-2">
              {PO_OPTIONS.map((o) => {
                const on = opt === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      setOpt(o.id);
                      setPoDone(false);
                    }}
                    className={`flex flex-col items-start gap-[2px] rounded-[8px] bg-white px-3 py-2.5 text-left text-[14px] text-ink ${
                      on ? "border-[1.5px] border-ink" : "border border-[rgba(23,23,23,0.12)]"
                    }`}
                  >
                    <span className="font-medium">{o.label}</span>
                    <span className="text-[12px] text-muted">{o.sub}</span>
                  </button>
                );
              })}
            </div>
            <button type="button" className={`${PILL_P} mt-3 w-full`} onClick={() => setPoDone(true)}>
              {poDone ? "Sent" : option.go}
            </button>
            {poDone && <p className={`mt-2.5 mb-0 text-[13px] text-body ${RISE}`}>{option.done}</p>}
          </Recommendation>
        </div>
      )}
    </main>
  );
}
