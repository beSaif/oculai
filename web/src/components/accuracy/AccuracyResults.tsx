import Link from "next/link";
import { evaluation, pct, type EvalSet } from "@/lib/evaluation";
import { routes } from "@/lib/routes";

const CARD = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-white";
const SR = "absolute h-px w-px overflow-hidden [clip:rect(0_0_0_0)]";
const DISP = { pay: "Pay", not_pay: "Don't pay" } as const;

function Headline({
  icon,
  title,
  value,
  valueClass,
  note,
}: {
  icon?: React.ReactNode;
  title: string;
  value: string;
  valueClass: string;
  note: React.ReactNode;
}) {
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

const correct = (s: EvalSet) => s.paid + s.stopped;

export function AccuracyResults() {
  const E = evaluation();
  const { all, heldOut: H, checks: C } = E;

  return (
    <div className="flex flex-col gap-6">
      {/* HEADLINE */}
      <div className="grid grid-cols-3 gap-4 max-[960px]:grid-cols-1">
        <Headline
          title="Decision accuracy, held-out invoices"
          value={pct(correct(H), H.n)}
          valueClass="text-ink"
          note={
            <>
              {correct(H)} of {H.n} never seen in fine-tuning. On all {all.n} train invoices: {correct(all)} of {all.n} ({pct(correct(all), all.n, 2)}
              ).
            </>
          }
        />
        <Headline
          icon={
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#b42318"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M6 18L18 6" />
            </svg>
          }
          title="False pays, the costly error"
          value={String(all.falsePay)}
          valueClass={all.falsePay ? "text-stop" : "text-ink"}
          note={`of ${all.truthNotPay} invoices that should not be paid (${pct(all.falsePay, all.truthNotPay)}). Held-out: ${H.falsePay} of ${H.truthNotPay}.`}
        />
        <Headline
          icon={
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#9a3412"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v6M12 16.5v.5" />
            </svg>
          }
          title="False blocks, the cheap error"
          value={String(all.falseBlock)}
          valueClass="text-ink"
          note={`of ${all.truthPay} good invoices held back (${pct(all.falseBlock, all.truthPay)}). Held-out: ${H.falseBlock} of ${H.truthPay}.`}
        />
      </div>

      <div className="flex flex-wrap items-stretch gap-6">
        {/* CONFUSION MATRIX */}
        <section aria-labelledby="cm-h" className={`${CARD} min-w-0 flex-[1_1_520px] px-5 pt-4 pb-5`}>
          <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="cm-h" className="m-0 text-base font-medium text-ink">
              Where it is right and wrong
            </h2>
            <span className="num text-[13px] text-muted">All {all.n} train invoices</span>
          </div>
          <div className="overflow-x-auto">
            <table className="num w-full min-w-[440px] border-collapse text-sm">
              <caption className={SR}>Confusion matrix of the known answer against the model&apos;s decision</caption>
              <thead>
                <tr>
                  <td className="w-[150px]" />
                  <th scope="col" className="px-2 pt-0 pb-2 text-left text-[13px] font-medium text-body">
                    Model said Pay
                  </th>
                  <th scope="col" className="px-2 pt-0 pb-2 text-left text-[13px] font-medium text-body">
                    Model said Don&apos;t pay
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row" className="py-2 pr-3 pl-0 text-left align-top text-[13px] font-medium text-body">
                    Truth: Pay
                    <br />
                    <span className="font-normal text-muted">{all.truthPay} invoices</span>
                  </th>
                  <MatrixCell n={all.paid} label="Correctly paid" className="bg-pay-bg" numClass="text-pay" />
                  <MatrixCell
                    n={all.falseBlock}
                    label={`False block, ${pct(all.falseBlock, all.truthPay)}`}
                    className="bg-review-bg"
                    numClass="text-review"
                  />
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 pl-0 text-left align-top text-[13px] font-medium text-body">
                    Truth: Don&apos;t pay
                    <br />
                    <span className="font-normal text-muted">{all.truthNotPay} invoices</span>
                  </th>
                  <MatrixCell
                    n={all.falsePay}
                    label={`False pay, ${pct(all.falsePay, all.truthNotPay)}`}
                    className={all.falsePay ? "bg-stop-bg outline-[1.5px] outline-offset-2 outline-stop outline-solid" : "bg-hover"}
                    numClass={all.falsePay ? "text-stop" : "text-ink"}
                  />
                  <MatrixCell n={all.stopped} label="Correctly stopped" className="bg-hover" numClass="text-ink" />
                </tr>
              </tbody>
            </table>
          </div>

          <h3 className="mt-[18px] mb-1 text-sm font-medium text-ink">Every wrong decision</h3>
          {E.misses.length ? (
            <ul className="m-0 list-none p-0">
              {E.misses.map((m) => (
                <li
                  key={m.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-[rgba(23,23,23,0.08)] py-2 text-[13px]"
                >
                  <Link href={routes.invoice(m.id)} className="lnk font-medium">
                    {m.vendor} · {m.number}
                  </Link>
                  <span className="text-body">
                    Model said {DISP[m.model]}, truth is {DISP[m.truth]}
                    {m.heldOut ? " · held-out" : " · seen in fine-tuning"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-[13px] text-muted">None.</p>
          )}
        </section>

        {/* CHECKS */}
        <section aria-labelledby="ck-h" className={`${CARD} min-w-0 flex-[1_1_460px] px-5 pt-4 pb-5`}>
          <h2 id="ck-h" className="m-0 text-base font-medium text-ink">
            What the database checks catch on their own
          </h2>
          <p className="mt-1 mb-3.5 text-[13px] text-muted">
            The six deterministic checks, run on the values the model read, without the model&apos;s decision. They are the part a person can verify
            line by line.
          </p>
          <div className="grid grid-cols-3 gap-2 max-[560px]:grid-cols-1">
            <div className="bg-pay-bg px-3 py-2.5">
              <div className="num text-[24px] leading-8 font-medium text-pay">{C.caught}</div>
              <div className="text-[13px] text-body">of {all.truthNotPay} refused invoices stopped by a check</div>
            </div>
            <div className="bg-hover px-3 py-2.5">
              <div className="num text-[24px] leading-8 font-medium text-ink">{C.modelOnly}</div>
              <div className="text-[13px] text-body">refused, but pass every check: only the model stops them</div>
            </div>
            <div className={`${C.falseAlarms ? "bg-review-bg" : "bg-hover"} px-3 py-2.5`}>
              <div className={`num text-[24px] leading-8 font-medium ${C.falseAlarms ? "text-review" : "text-ink"}`}>{C.falseAlarms}</div>
              <div className="text-[13px] text-body">of {all.truthPay} good invoices a check would block</div>
            </div>
          </div>
          <h3 className="mt-[18px] mb-2 text-sm font-medium text-ink">Refused invoices, by the main reason</h3>
          {C.byCheck.map(({ key, label, n }) => (
            <div key={key} className="grid min-h-7 grid-cols-[minmax(120px,200px)_minmax(0,1fr)_48px] items-center gap-3">
              <span className="text-[13px] text-body">{label}</span>
              <span aria-hidden="true" className="block h-2 bg-hover">
                <span className="block h-2 bg-ink" style={{ width: ((n / C.caught) * 100).toFixed(1) + "%" }} />
              </span>
              <span className="num text-right text-[13px] text-ink">{n}</span>
            </div>
          ))}
        </section>
      </div>

      {/* PER FIELD */}
      <section aria-labelledby="pf-h" className={CARD}>
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4 pb-3">
          <h2 id="pf-h" className="m-0 text-base font-medium text-ink">
            Field extraction, exact match
          </h2>
          <span className="inline-flex items-center gap-2 text-[13px] text-muted">
            <span className="border-b-2 border-dashed border-review text-body">95.0</span> below 95%, worth a closer look
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="num w-full min-w-[520px] border-collapse text-sm">
            <caption className={SR}>Exact-match rate per extracted field, held-out and all train invoices</caption>
            <thead>
              <tr className="h-9 border-y border-[rgba(23,23,23,0.10)] bg-page text-[13px] text-muted">
                <th scope="col" className="px-5 text-left font-medium">
                  Field
                </th>
                <th scope="col" className="px-4 text-right font-medium text-ink">
                  Held-out ({H.n})
                </th>
                <th scope="col" className="pr-5 pl-4 text-right font-medium">
                  All train ({all.n})
                </th>
              </tr>
            </thead>
            <tbody>
              {all.fields.map((f, i) => {
                const h = H.fields[i].exact / H.n;
                const a = f.exact / all.n;
                const mark = (v: number) => (v < 0.95 ? "border-b-2 border-dashed border-review text-ink" : "text-body");
                return (
                  <tr key={f.k} className="h-9 border-b border-[rgba(23,23,23,0.10)] hover:bg-page">
                    <th scope="row" className="px-5 text-left font-normal text-ink">
                      {f.label}
                    </th>
                    <td className="px-4 text-right">
                      <span className={mark(h)}>{(h * 100).toFixed(1)}</span>
                    </td>
                    <td className="pr-5 pl-4 text-right">
                      <span className={mark(a)}>{(a * 100).toFixed(1)}</span>
                    </td>
                  </tr>
                );
              })}
              <tr className="h-10 bg-page">
                <th scope="row" className="px-5 text-left font-medium text-ink">
                  Every field right
                </th>
                <td className="px-4 text-right font-semibold text-ink">{pct(H.allFields, H.n)}</td>
                <td className="pr-5 pl-4 text-right font-semibold text-ink">{pct(all.allFields, all.n)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="m-0 px-5 pt-3 pb-3.5 text-[13px] text-muted">
          Exact match after normalising: dates to ISO, amounts to two decimals, IBAN without spaces. A field the invoice does not have counts as right
          when the model also leaves it empty.
        </p>
      </section>

      {/* SUBMISSION */}
      <section aria-labelledby="h-kx" className="rounded-lg border border-line bg-white px-5 py-4">
        <h2 id="h-kx" className="m-0 text-base leading-6 font-medium text-ink">
          Test set submission
        </h2>
        <p className="mt-0.5 mb-0 text-[14px] leading-[22px] text-body">
          The same pipeline answered the {E.test.n} test invoices: <span className="num font-medium text-ink">{E.test.pay} Pay</span>,{" "}
          <span className="num font-medium text-ink">{E.test.notPay} Don&apos;t pay</span>. Those answers are what the Inbox shows on the test set and
          what was submitted (<span className="mono text-[13px]">results/submission.csv</span>).
        </p>
      </section>

      <p className="m-0 text-[13px] text-muted">
        Computed in the browser from <span className="mono">train.json</span> (truth and model answer per invoice) and the 82 held-out ids in{" "}
        <span className="mono">results/val_pathb_82.csv</span>. 318 of the 400 train invoices were used to fine-tune the model, so read the held-out
        column first.{" "}
        <Link href={routes.inbox} className="lnk font-medium">
          Open the train inbox
        </Link>
      </p>
    </div>
  );
}
