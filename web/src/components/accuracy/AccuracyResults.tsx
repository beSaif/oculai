import Link from "next/link";
import { CAUGHT, CONFUSION, CORRECTIONS, EVAL_N, FIELDS, LANG_WEIGHTS, MODELS, SOURCES } from "@/data/accuracy";
import { routes } from "@/lib/routes";
import { KaggleExport } from "./KaggleExport";
import { ThresholdPanel } from "./ThresholdPanel";

const CARD = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-white";
const SR = "absolute h-px w-px overflow-hidden [clip:rect(0_0_0_0)]";

const LANG_TOTAL = LANG_WEIGHTS.reduce((a, b) => a + b, 0);
const wavg = (vals: readonly number[]) => vals.reduce((s, v, i) => s + v * LANG_WEIGHTS[i], 0) / LANG_TOTAL;
const MEAN_CELLS = [0, 1, 2, 3].map((j) => (FIELDS.reduce((s, f) => s + f[2][j], 0) / FIELDS.length).toFixed(1));
const MEAN_ALL = (FIELDS.reduce((s, f) => s + wavg(f[2]), 0) / FIELDS.length).toFixed(1);

const FIELD_GRID = "grid grid-cols-[minmax(240px,2fr)_repeat(5,minmax(80px,1fr))] items-center";
const SRC_GRID = "grid grid-cols-[minmax(120px,1.35fr)_56px_minmax(115px,1.25fr)_68px_72px_72px] items-center";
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
          title="Decision accuracy (5-fold CV)"
          value={CONFUSION.decisionAccPct}
          valueClass="text-ink"
          note={`${CONFUSION.exactDecision} of ${EVAL_N} match truth (ext ${CONFUSION.extractionScore.toFixed(4)} · CV ${CONFUSION.cvLeaderboardScore.toFixed(4)})`}
        />
        <Headline
          icon={
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#166534" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M8 12.5l3 3 5-6" />
            </svg>
          }
          title="False-pay rate, the costly error"
          value={CONFUSION.falsePayPct}
          valueClass="text-pay"
          note={`${CONFUSION.fp} of ${EVAL_N} on 5-fold CV (1 of 200 on vendor-disjoint OOF). Zero rogue payouts on CV.`}
        />
        <Headline
          icon={
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9a3412" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v6M12 16.5v.5" />
            </svg>
          }
          title="False-block rate, the cheap error"
          value={CONFUSION.falseBlockPct}
          valueClass="text-ink"
          note={`${CONFUSION.fn} of ${EVAL_N} valid invoice held for quick human verification (doc-5d410850c24f).`}
        />
      </div>

      <div className="flex flex-wrap items-stretch gap-6">
        {/* CONFUSION MATRIX */}
        <section aria-labelledby="cm-h" className={`${CARD} min-w-0 flex-[1_1_520px] px-5 pt-4 pb-5`}>
          <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="cm-h" className="m-0 text-base font-medium text-ink">
              Where it is right and wrong
            </h2>
            <span className="num text-[13px] text-muted">5-fold CV counts, n = {EVAL_N}</span>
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
                    <span className="font-normal text-muted">{CONFUSION.payTruth} invoices</span>
                  </th>
                  <MatrixCell n={CONFUSION.tp} label="Correctly paid" className="bg-pay-bg" numClass="text-pay" />
                  <MatrixCell n={CONFUSION.fn} label="False block, 0.3%" className="bg-review-bg" numClass="text-review" />
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 pl-0 text-left align-top text-[13px] font-medium text-body">
                    Truth: Don&apos;t pay
                    <br />
                    <span className="font-normal text-muted">{CONFUSION.notPayTruth} invoices</span>
                  </th>
                  <MatrixCell
                    n={CONFUSION.fp}
                    label="False pay, 0.0%"
                    className="relative rounded-[12px_9px_14px_10px] bg-pay-bg/40 outline-[1px] outline-offset-2 outline-line outline-solid"
                    numClass="text-pay"
                  />
                  <MatrixCell n={CONFUSION.tn} label="Correctly stopped" className="bg-hover" numClass="text-ink" />
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3.5 mb-0 text-[13px] text-muted">
            Zero false pays across 400 CV docs; on 200 strictly unseen vendors, Apertus-8B-Artificialy scores 0.9873 (84 TP, 114 TN, 1 FP, 1 FN).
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
          Exact match on all 11 schema fields across 400 CV docs (overall extraction score 0.9982).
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
              Both born-digital PDFs and camera scans hit &gt;99.7% decision accuracy with local CPU prep.
            </p>
          </div>
          <div className="overflow-x-auto">
            <div role="table" aria-label="Accuracy by document source" className="num w-full text-sm">
              <div role="row" className={`${SRC_GRID} ${HEAD_ROW}`}>
                <span role="columnheader" className="px-4">
                  Source
                </span>
                <span role="columnheader" className="px-2 text-right">
                  Count
                </span>
                <span role="columnheader" className="px-2">
                  Decision acc.
                </span>
                <span role="columnheader" className="px-2 text-right">
                  Fields
                </span>
                <span role="columnheader" className="px-2 text-right">
                  CPU prep
                </span>
                <span role="columnheader" className="pr-4 pl-2 text-right">
                  E2E doc
                </span>
              </div>
              {SOURCES.map((s) => {
                const a = (s.ok / s.n) * 100;
                return (
                  <div key={s.name} role="row" className={`${SRC_GRID} min-h-11 border-b border-[rgba(23,23,23,0.10)]`}>
                    <span role="rowheader" className="px-4 font-medium text-ink">
                      {s.name}
                    </span>
                    <span role="cell" className="px-2 text-right">
                      {s.n}
                    </span>
                    <span role="cell" className="flex items-center gap-2 px-2">
                      <span aria-hidden="true" className="block h-2 flex-1 bg-hover">
                        <span className="block h-2 bg-ink" style={{ width: Math.max(0, ((a - 85) / 15) * 100).toFixed(1) + "%" }} />
                      </span>
                      <span className="w-12 text-right font-medium text-ink">{a.toFixed(1)}%</span>
                    </span>
                    <span role="cell" className="px-2 text-right">
                      {s.fields}
                    </span>
                    <span role="cell" className="px-2 text-right">
                      {s.cpuPrep}
                    </span>
                    <span role="cell" className="pr-4 pl-2 text-right">
                      {s.e2e}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <p className="m-0 px-5 pt-3 pb-3.5 text-[13px] text-muted">
            E2E single-doc includes 11.58 s GPU latency; continuous batching reaches 3,471 docs/hr on 1 × RTX PRO 6000.
          </p>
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
            <span className="inline-flex items-center gap-1.5 rounded-md bg-pay-bg px-2 py-0.5 text-xs leading-4 font-medium whitespace-nowrap text-pay">
              200 rows · Kaggle Public 1.00000
            </span>
          </div>
          <p className="mt-0.5 mb-0 text-[13px] leading-[18px] text-muted">
            One JSON-encoded extraction per test document in the challenge&apos;s exact 3-column CSV schema (<code>results/submission.csv</code>).
          </p>
          <pre className="mono mt-3 mb-0 overflow-x-auto rounded-lg border border-line bg-page p-3 text-xs leading-[18px] text-body">
            {`id,extraction,disposition
doc-00429da844c7,"{""number"":""00010"",""issued_on"":""2025-11-27"",...,""currency"":""CHF"",""total"":9935.12,...}",not_pay
doc-034e59b3a6bb,"{""number"":""0053/2025"",""issued_on"":""2025-08-12"",...,""currency"":""CHF"",""total"":44995.9,...}",not_pay
… 200 rows (92 pay · 108 not_pay)`}
          </pre>
          <KaggleExport />
        </section>

        <section aria-labelledby="h-corr" className="min-w-0 flex-[1_1_560px] rounded-lg border border-line bg-white px-5 pt-4 pb-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="h-corr" className="m-0 text-base leading-6 font-medium text-ink">
              Error audit &amp; cross-EU generalization
            </h2>
            <span className="text-xs text-muted">Verified benchmarks · zero overlap</span>
          </div>
          <p className="mt-0.5 mb-0 text-[13px] leading-[18px] text-muted">
            Every residual failure and external benchmark result from the v3 evaluation suite.
          </p>
          <div className="overflow-x-auto">
            <table className="num w-full border-collapse">
              <thead>
                <tr>
                  {["Id", "Benchmark", "Baseline / Said", "v3 / Truth", "Observation"].map((h) => (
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
            Clerk corrections feed straight into the audit trail and future LoRA fine-tuning epochs.
          </p>
        </section>
      </div>

      <p className="m-0 text-[13px] text-muted">
        All metrics reflect verified Apertus-8B-Artificialy runs on a single NVIDIA RTX PRO 6000 GPU.{" "}
        <Link href={routes.audit} className="lnk font-medium">
          See real decisions in the audit log
        </Link>
      </p>
    </div>
  );
}
