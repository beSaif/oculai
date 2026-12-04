import Link from "next/link";
import { DEMO_STEPS, JUDGE_QUESTIONS } from "@/data/demo";
import { routes } from "@/lib/routes";
import { StageChecklist } from "./StageChecklist";

const Arrow = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </svg>
);

/** The presenter's script for the 3-minute demo (Demo.dc.html). */
export function DemoTour() {
  return (
    <main className="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 max-[720px]:px-4">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-[820px]">
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">Demo tour, 3 minutes</h1>
          <p className="m-0 mt-0.5 text-[13px] leading-[18px] text-muted">
            One story from inbox to bank file. Click Open on each step; every screen links back here from the side panel.
          </p>
        </div>
        <Link
          href={routes.overview}
          className="btn-p box-border inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-ink bg-ink px-4 text-sm font-medium text-white no-underline"
        >
          Start the tour
          <Arrow />
        </Link>
      </div>
      <div className="flex flex-wrap items-start gap-6">
        <section aria-labelledby="h-steps" className="min-w-0 flex-[2_1_720px] rounded-lg border border-line bg-surface">
          <h2 id="h-steps" className="m-0 px-5 pt-4 pb-2 text-base leading-6 font-medium text-ink">
            Steps and what to say
          </h2>
          <ol className="m-0 list-none p-0">
            {DEMO_STEPS.map((s) => (
              <li
                key={s.time}
                className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-start gap-4 border-t border-[rgba(23,23,23,0.06)] px-5 py-4"
              >
                <span className="mono pt-0.5 text-[13px] text-muted">{s.time}</span>
                <div className="min-w-0">
                  <div className="text-[15px] font-medium text-ink">{s.title}</div>
                  <div className="mt-1 text-[13px] text-muted">{s.todo}</div>
                  <div className="mt-1.5 border-l-2 border-[#fde68a] pl-3 text-sm leading-[21px] text-body">{s.say}</div>
                </div>
                <Link
                  href={s.href}
                  className="btn-s box-border inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-[rgba(23,23,23,0.16)] bg-surface px-4 text-[13px] font-medium text-ink no-underline"
                >
                  Open
                  <Arrow />
                </Link>
              </li>
            ))}
          </ol>
        </section>
        <aside className="flex min-w-0 flex-[1_1_360px] flex-col gap-4">
          <StageChecklist />
          <section aria-labelledby="h-one" className="rounded-xl border border-[#16653429] bg-pay-bg px-5 py-4">
            <h2 id="h-one" className="m-0 text-base leading-6 font-medium text-pay">
              The one line to remember
            </h2>
            <p className="m-0 mt-2 text-[15px] leading-[22px] text-ink">
              It reads the invoice like a careful clerk, checks it against your own records, and shows its evidence on the
              paper. Open models, on your own servers.
            </p>
          </section>
          <section aria-labelledby="h-q" className="rounded-lg border border-line bg-surface px-5 py-4">
            <h2 id="h-q" className="m-0 text-base leading-6 font-medium text-ink">
              Likely judge questions
            </h2>
            <dl className="m-0 mt-2.5 flex flex-col gap-2.5 text-[13px] leading-[19px]">
              {JUDGE_QUESTIONS.map(([q, a]) => (
                <div key={q}>
                  <dt className="font-medium text-ink">{q}</dt>
                  <dd className="m-0 mt-0.5 text-muted">{a}</dd>
                </div>
              ))}
            </dl>
          </section>
        </aside>
      </div>
    </main>
  );
}
