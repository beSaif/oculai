import Link from "next/link";
import { CAUGHT, CORRECTIONS, FIELDS, LANG_WEIGHTS, MODELS, SOURCES } from "@/data/accuracy";
import { routes } from "@/lib/routes";
import { KaggleExport } from "./KaggleExport";
import { ThresholdPanel } from "./ThresholdPanel";

const CARD = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-white";
const SR = "absolute h-px w-px overflow-hidden [clip:rect(0_0_0_0)]";

const wavg = (vals: readonly number[]) => vals.reduce((s, v, i) => s + v * LANG_WEIGHTS[i], 0) / 400;
const MEAN_CELLS = [0, 1, 2, 3].map((j) => (FIELDS.reduce((s, f) => s + f[2][j], 0) / FIELDS.length).toFixed(1));
const MEAN_ALL = (FIELDS.reduce((s, f) => s + wavg(f[2]), 0) / FIELDS.length).toFixed(1);

const FIELD_GRID = "grid grid-cols-[minmax(240px,2fr)_repeat(5,minmax(80px,1fr))] items-center";
const SRC_GRID = "grid grid-cols-[minmax(110px,1.1fr)_72px_minmax(170px,2fr)_92px_112px_104px] items-center";
const HEAD_ROW = "h-9 bg-page border-y border-[rgba(23,23,23,0.10)] text-muted text-[13px] font-medium";

function Headline({ icon, title, value, valueClass, note }: { icon?: React.ReactNode; title: string; value: string; valueClass: string; note: string }) {
  return (
    <div className={`${CARD} px-5 pt-4 pb-[18px]`}>
      <div className="flex items-center gap-1.5 text-sm font-medium text-body">
        {icon}
        {title}
      </div>
      <div className={`num text-[40px] leading-[48px] font-medium ${valueClass}`}>{value}</div>
      <div className="num text-[13px] text-muted">{note}</div>
    </div>
  );
}

function MatrixCell({ n, label, className, numClass }: { n: number; label: string; className: string; numClass: string }) {
  return (
    <td className="p-1">
      <div className={`box-border min-h-[76px] px-4 py-3.5 ${className}`}>
        <div className={`text-[28px] leading-[34px] font-medium ${numClass}`}>{n}</div>
        <div className="text-[13px] text-body">{label}</div>
      </div>
    </td>
  );
}

export function AccuracyResults() {
  return (
    <div className="flex flex-col gap-6">
      {/* HEADLINE */}
      <div className="grid grid-cols-3 gap-4 max-[960px]:grid-cols-1">
        <Headline
          title="Decision accuracy"
          value="96.5%"
          valueClass="text-ink"
          note="386 of 400 decided like the labelled truth, before any human review"
        />
        <Headline
          icon={
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#b42318" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M6 18L18 6" />
            </svg>
          }
          title="False-pay rate, the costly error"
          value="0.5%"
          valueClass="text-stop"
          note="2 of 400 would have been paid but should not. Money that leaves and may not come back."
        />
        <Headline
          icon={
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9a3412" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v6M12 16.5v.5" />
            </svg>
          }
          title="False-block rate, the cheap error"
          value="3.0%"
          valueClass="text-ink"
          note="12 of 400 good invoices held back. Costs a clerk a few minutes and a phone call."
        />
      </div>

      <div className="flex flex-wrap items-stretch gap-6">
        {/* CONFUSION MATRIX */}
        <section aria-labelledby="cm-h" className={`${CARD} min-w-0 flex-[1_1_520px] px-5 pt-4 pb-5`}>
          <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="cm-h" className="m-0 text-base font-medium text-ink">
              Where it is right and wrong
            </h2>
            <span className="num text-[13px] text-muted">Counts, n = 400</span>
          </div>
          <div className="overflow-x-auto">
            <table className="num w-full min-w-[440px] border-collapse text-sm">
              <caption className={SR}>Confusion matrix of labelled truth against machine decision</caption>
              <thead>
                <tr>
                  <td className="w-[150px]" />
                  <th scope="col" className="px-2 pt-0 pb-2 text-left text-[13px] font-medium text-body">
                    Machine said Pay
                  </th>
                  <th scope="col" className="px-2 pt-0 pb-2 text-left text-[13px] font-medium text-body">
                    Machine said Don&apos;t pay
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row" className="py-2 pr-3 pl-0 text-left align-top text-[13px] font-medium text-body">
                    Truth: Pay
                    <br />
                    <span className="font-normal text-muted">300 invoices</span>
                  </th>
                  <MatrixCell n={288} label="Correctly paid" className="bg-pay-bg" numClass="text-pay" />
                  <MatrixCell n={12} label="False block, 3.0%" className="bg-review-bg" numClass="text-review" />
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 pl-0 text-left align-top text-[13px] font-medium text-body">
                    Truth: Don&apos;t pay
                    <br />
                    <span className="font-normal text-muted">100 invoices</span>
                  </th>
                  <MatrixCell
                    n={2}
                    label="False pay, 0.5%"
                    className="relative rounded-[12px_9px_14px_10px] bg-stop-bg outline-[1.5px] outline-offset-2 outline-stop outline-solid"
                    numClass="text-stop"
                  />
                  <MatrixCell n={98} label="Correctly stopped" className="bg-hover" numClass="text-ink" />
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3.5 mb-0 text-[13px] text-stop italic">
            The 2 false pays: a tampered PDF whose edited total still matched its line items, and an invoice 3% over its PO,
            inside the old tolerance. Both now have a check.
          </p>
          <h3 className="mt-[18px] mb-2 text-sm font-medium text-ink">Don&apos;t-pay cases caught, by reason</h3>
          {CAUGHT.map(([label, got, of]) => (
            <div key={label} className="grid min-h-7 grid-cols-[minmax(120px,190px)_minmax(0,1fr)_64px] items-center gap-3">
              <span className="text-[13px] text-body">{label}</span>
              <span aria-hidden="true" className="block h-2 bg-hover">
                <span
                  className={`block h-2 ${got === of ? "bg-pay" : "bg-stop"}`}
                  style={{ width: ((got / of) * 100).toFixed(1) + "%" }}
                />
              </span>
              <span className="num text-right text-[13px] text-ink">
                {got} / {of}
              </span>
            </div>
          ))}
        </section>

        {/* THRESHOLD */}
        <ThresholdPanel />
      </div>

      {/* PER FIELD */}
      <section aria-labelledby="pf-h" className={CARD}>
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4 pb-3">
          <h2 id="pf-h" className="m-0 text-base font-medium text-ink">
            Field extraction, exact match by language
          </h2>
          <span className="inline-flex items-center gap-2 text-[13px] text-muted">
            <span className="border-b-2 border-dashed border-review text-body">95.0</span> below 95%, worth a closer look
          </span>
        </div>
        <div className="overflow-x-auto">
          <div
            role="table"
            aria-label="Exact-match accuracy in percent for 11 extracted fields, by invoice language"
            className="num min-w-[720px] text-sm"
          >
            <div role="row" className={`${FIELD_GRID} ${HEAD_ROW}`}>
              <span role="columnheader" className="px-5">
                Field
              </span>
              {(["DE", "FR", "IT", "EN"] as const).map((l, i) => (
                <span key={l} role="columnheader" className="px-4 text-right">
                  {l} <span className="font-normal">({LANG_WEIGHTS[i]})</span>
                </span>
              ))}
              <span role="columnheader" className="pr-5 pl-4 text-right text-ink">
                All (400)
              </span>
            </div>
            {FIELDS.map(([label, key, vals]) => (
              <div key={key} role="row" className={`${FIELD_GRID} min-h-9 border-b border-[rgba(23,23,23,0.10)] hover:bg-page`}>
                <span role="rowheader" className="px-5">
                  <span className="text-ink">{label}</span> <span className="mono text-xs text-muted">{key}</span>
                </span>
                {vals.map((v, i) => (
                  <span key={i} role="cell" className="px-4 text-right">
                    <span className={v < 95 ? "border-b-2 border-dashed border-review text-ink" : "text-body"}>{v.toFixed(1)}</span>
                  </span>
                ))}
                <span role="cell" className="pr-5 pl-4 text-right font-medium text-ink">
                  {wavg(vals).toFixed(1)}
                </span>
              </div>
            ))}
            <div role="row" className={`${FIELD_GRID} h-10 bg-page`}>
              <span role="rowheader" className="px-5 font-medium text-ink">
                Mean of 11 fields
              </span>
              {MEAN_CELLS.map((v, i) => (
                <span key={i} role="cell" className="px-4 text-right font-medium text-ink">
                  {v}
                </span>
              ))}
              <span role="cell" className="pr-5 pl-4 text-right font-semibold text-ink">
                {MEAN_ALL}
              </span>
            </div>
          </div>
        </div>
        <p className="m-0 px-5 pt-3 pb-3.5 text-[13px] text-muted">
          Exact match after normalising: dates to ISO, amounts to two decimals, IBAN and VAT ID without spaces. Due dates
          are weakest in FR and IT, where terms are often written out (&quot;à 30 jours&quot;, &quot;30 gg d.f.f.m.&quot;).
        </p>
      </section>

      <div className="flex flex-wrap items-stretch gap-6">
        {/* PER SOURCE */}
        <section aria-labelledby="ps-h" className={`${CARD} min-w-0 flex-[1_1_560px]`}>
          <div className="px-5 pt-4 pb-3">
            <h2 id="ps-h" className="m-0 text-base font-medium text-ink">
              By source
            </h2>
            <p className="mt-0.5 mb-0 text-[13px] text-muted">
              Phone photos are the hard case. That is where the 0.85 threshold earns its keep.
            </p>
          </div>
          <div className="overflow-x-auto">
            <div role="table" aria-label="Accuracy by document source" className="num min-w-[640px] text-sm">
              <div role="row" className={`${SRC_GRID} ${HEAD_ROW}`}>
                <span role="columnheader" className="px-5">
                  Source
                </span>
                <span role="columnheader" className="px-3 text-right">
                  Invoices
                </span>
                <span role="columnheader" className="px-3">
                  Decision accuracy
                </span>
                <span role="columnheader" className="px-3 text-right">
                  Fields exact
                </span>
                <span role="columnheader" className="px-3 text-right">
                  OCR characters
                </span>
                <span role="columnheader" className="pr-5 pl-3 text-right">
                  Median time
                </span>
              </div>
              {SOURCES.map((s) => {
                const a = (s.ok / s.n) * 100;
                return (
                  <div key={s.name} role="row" className={`${SRC_GRID} h-11 border-b border-[rgba(23,23,23,0.10)]`}>
                    <span role="rowheader" className="px-5 font-medium text-ink">
                      {s.name}
                    </span>
                    <span role="cell" className="px-3 text-right">
                      {s.n}
                    </span>
                    <span role="cell" className="flex items-center gap-2.5 px-3">
                      <span aria-hidden="true" className="block h-2 flex-1 bg-hover">
                        <span className="block h-2 bg-ink" style={{ width: Math.max(0, ((a - 85) / 15) * 100).toFixed(1) + "%" }} />
                      </span>
                      <span className="w-12 text-right font-medium text-ink">{a.toFixed(1)}%</span>
                    </span>
                    <span role="cell" className="px-3 text-right">
                      {s.fields}
                    </span>
                    <span role="cell" className="px-3 text-right">
                      {s.ocr}
                    </span>
                    <span role="cell" className="pr-5 pl-3 text-right">
                      {s.time}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <p className="m-0 px-5 pt-3 pb-3.5 text-[13px] text-muted">Decision accuracy bars start at 85% so the differences are visible.</p>
        </section>

        {/* MODELS */}
        <section aria-labelledby="md-h" className={`${CARD} min-w-0 flex-[1_1_420px] px-5 pt-4 pb-[18px]`}>
          <h2 id="md-h" className="m-0 text-base font-medium text-ink">
            Models, all open weights, on-prem
          </h2>
          <p className="mt-0.5 mb-3 text-[13px] text-muted">Every invoice is read, checked and decided on our own hardware.</p>
          <ul className="m-0 list-none p-0">
            {MODELS.map((m) => (
              <li key={m.name} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-t border-[rgba(23,23,23,0.10)] py-2.5">
                <span className="text-sm font-medium text-ink">{m.name}</span>
                <span className="num text-right text-[13px] text-body">{m.time}</span>
                <span className="col-span-full text-[13px] text-muted">{m.role}</span>
              </li>
            ))}
          </ul>
          <div className="mt-1.5 flex items-start gap-2 bg-pay-bg px-3 py-2.5 text-[13px] font-medium text-pay">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
              <circle cx="12" cy="12" r="9" />
              <path d="M8 12.5l3 3 5-6" />
            </svg>
            <span>No closed APIs at runtime. No invoice, IBAN or vendor record leaves the building.</span>
          </div>
        </section>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <section aria-labelledby="h-kx" className="min-w-0 flex-[1_1_560px] rounded-lg border border-line bg-white px-5 py-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="h-kx" className="m-0 text-base leading-6 font-medium text-ink">
              Kaggle submission
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-review-bg px-2 py-0.5 text-xs leading-4 font-medium whitespace-nowrap text-review">
              Placeholder until the real run
            </span>
          </div>
          <p className="mt-0.5 mb-0 text-[13px] leading-[18px] text-muted">
            One row per test document, in the challenge&apos;s column order. Built from the same pipeline as the app, so the
            score and the screens agree.
          </p>
          <pre className="mono mt-3 mb-0 overflow-x-auto rounded-lg border border-line bg-page p-3 text-xs leading-[18px] text-body">
            {`document_id,vendor_name,invoice_number,invoice_date,due_date,po_number,vat_id,iban,currency,net_amount,vat_amount,total_amount,decision
[DOC_ID],[...],[...],[...],[...],[...],[...],[...],CHF,[...],[...],[...],pay
[DOC_ID],[...],[...],[...],[...],[...],[...],[...],CHF,[...],[...],[...],not_pay
… [N] rows`}
          </pre>
          <KaggleExport />
        </section>

        <section aria-labelledby="h-corr" className="min-w-0 flex-[1_1_560px] rounded-lg border border-line bg-white px-5 pt-4 pb-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="h-corr" className="m-0 text-base leading-6 font-medium text-ink">
              Corrections from reviewers
            </h2>
            <span className="text-xs text-muted">This week · added to the next evaluation run</span>
          </div>
          <p className="mt-0.5 mb-0 text-[13px] leading-[18px] text-muted">
            When someone presses &quot;The machine got this wrong&quot; on an invoice, it lands here with what the truth was.
          </p>
          <div className="overflow-x-auto">
            <table className="num w-full border-collapse">
              <thead>
                <tr>
                  {["Id", "Invoice", "Machine said", "Truth", "Cause"].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className="border-b border-line px-3 py-2 text-left text-xs leading-4 font-medium whitespace-nowrap text-muted"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {CORRECTIONS.map((c) => (
                  <tr key={c.id}>
                    {[<span key="id" className="mono">{c.id}</span>, c.invoice, c.said, c.truth, c.cause].map((cell, i) => (
                      <td
                        key={i}
                        className="border-b border-[rgba(23,23,23,0.06)] px-3 py-2.5 text-left align-top text-[13px] leading-[18px] text-body"
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="my-2 text-xs text-muted">
            Rule fix shipped for C-0139: totals may differ by up to CHF 0.05 when the total is rounded to 5 Rappen.
          </p>
        </section>
      </div>

      <p className="m-0 text-[13px] text-muted">
        All figures on this page are mock evaluation data for the hackathon prototype. Replace them with the real run before
        anyone relies on them.{" "}
        <Link href={routes.audit} className="lnk font-medium">
          See real decisions in the audit log
        </Link>
      </p>
    </div>
  );
}
