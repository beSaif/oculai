"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { INVOICES } from "@/data/invoices";
import { RISK_REASON } from "@/data/overview";
import { chf, days, dayMonth, dmy, dueText, fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import type { Decision } from "@/lib/types";
import { AlertCircle, ArrowRight, CheckCircle, Chevron, UploadIcon, XCircle } from "./icons";
import { OverviewLoading } from "./OverviewLoading";
import { WeekChart } from "./WeekChart";

type View = "normal" | "empty" | "loading";

const CARD = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface";
const HEAD = "flex flex-wrap items-baseline justify-between gap-2 border-b border-[rgba(23,23,23,0.10)] px-5 pt-4 pb-3";
const DUE_COLS = "grid grid-cols-[96px_124px_minmax(0,1fr)_136px_140px_16px] items-center gap-3 px-5";

/** Badge label, text colour, background (Main.dc.html uses a plain apostrophe here). */
const BADGE: Record<Decision, readonly [string, string, string]> = {
  pay: ["Pay", "#166534", "#f0fdf4"],
  not_pay: ["Don't pay", "#b42318", "#fef3f2"],
  review: ["Needs review", "#9a3412", "#fff7ed"],
};

const open = INVOICES.filter((x) => x.status === "open");
const need = open.filter((x) => x.decision !== "pay");
const ready = open.filter((x) => x.decision === "pay");
const lowConf = open.filter((x) => x.minConf < 0.85);
const openNot = open.filter((x) => x.decision === "not_pay");
const blocked = INVOICES.filter((x) => x.status === "blocked");
const released = INVOICES.filter((x) => x.status === "released" && x.received.slice(0, 10) === "2026-12-04");
const atRiskFmt = fmt(openNot.reduce((s, x) => s + chf(x), 0));

const riskSrc = INVOICES.filter((x) => x.decision === "not_pay" && (x.status === "open" || x.status === "blocked"));
const maxRisk = Math.max(...riskSrc.map(chf));
const riskRows = [...riskSrc].sort(
  (a, b) => Number(a.status === "blocked") - Number(b.status === "blocked") || chf(b) - chf(a),
);

const dueRows = open
  .map((x) => ({ x, left: days(x.due) }))
  .filter((r) => r.left <= 7)
  .sort((a, b) => a.left - b.left);

/** The overview of today's batch (Main.dc.html). */
export function OverviewScreen() {
  const params = useSearchParams();
  const raw = params.get("view");
  const view: View = raw === "empty" || raw === "loading" ? raw : "normal";

  return (
    <main className="mx-auto box-border flex max-w-[1520px] flex-col gap-6 px-8 pt-6 pb-12 max-[960px]:p-4">
      {view === "loading" ? <OverviewLoading /> : <Ready isEmpty={view === "empty"} />}
    </main>
  );
}

function Ready({ isEmpty }: { isEmpty: boolean }) {
  const nextId = need[0]?.id ?? "inv-001";
  const tiles = [
    {
      label: "Waiting for you",
      value: isEmpty ? 0 : open.length,
      sub: isEmpty ? "Inbox zero" : `${ready.length} ready · ${need.length} to check`,
      href: routes.inbox,
      tone: "",
    },
    {
      label: "Needs review",
      value: isEmpty ? 0 : lowConf.length,
      sub: isEmpty ? "All fields clear" : "Low-confidence field",
      href: routes.inbox,
      tone: "amber",
    },
    {
      label: "Don't pay",
      value: isEmpty ? 0 : openNot.length,
      sub: isEmpty ? "4 blocked today" : `+${blocked.length} blocked`,
      href: routes.inbox,
      tone: "red",
    },
    {
      label: "Released today",
      value: isEmpty ? 5 : released.length,
      sub: isEmpty ? "CHF 10'734.05 · 14:00 run" : "EUR 2'150.00 · 14:00 run",
      href: routes.paymentRun,
      tone: "green",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Greeting + CTAs */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-[1_1_420px]">
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">
            {isEmpty ? "All caught up, Saif." : "Good morning, Saif."}
          </h1>
        </div>
        <div className="flex flex-wrap gap-3">
          {!isEmpty && (
            <Link
              href={routes.invoice(nextId)}
              className="btn-p box-border inline-flex min-h-11 items-center gap-2 rounded-lg bg-ink px-[22px] text-[15px] font-medium whitespace-nowrap text-white no-underline"
            >
              Review next invoice
              <ArrowRight />
            </Link>
          )}
          <Link
            href={routes.upload}
            className="btn-s box-border inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#d4d4d4] bg-surface px-5 text-[15px] font-medium whitespace-nowrap text-body no-underline"
          >
            <UploadIcon />
            Upload invoices
          </Link>
        </div>
      </div>

      {/* Stat tiles */}
      <div className="grid grid-cols-4 gap-4 max-[960px]:grid-cols-2 max-[520px]:grid-cols-1">
        {tiles.map((t) => (
          <Link
            key={t.label}
            href={t.href}
            aria-label={`${t.label}: ${t.value}. ${t.sub}`}
            className={`${CARD} tile flex flex-col gap-0.5 px-4 pt-3.5 pb-4 text-body no-underline`}
          >
            <span className="flex items-center gap-1.5 text-[13px] font-medium text-body">
              {t.tone === "amber" && <AlertCircle stroke="#9a3412" />}
              {t.tone === "red" && <XCircle stroke="#b42318" />}
              {t.tone === "green" && <CheckCircle stroke="#166534" />}
              {t.label}
            </span>
            <span className="num text-[32px] leading-10 font-medium text-ink">{t.value}</span>
            <span className="text-[13px] text-muted">{t.sub}</span>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-start gap-6">
        {/* Left column */}
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-6">
          {isEmpty ? (
            <InboxZero />
          ) : (
            <>
              <RiskSection />
              <DueSoon />
            </>
          )}
        </div>

        {/* Right column */}
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-6">
          <WeekChart />
        </div>
      </div>
    </div>
  );
}

function RiskSection() {
  return (
    <section aria-labelledby="risk-h" className={CARD}>
      <div className={HEAD}>
        <h2 id="risk-h" className="m-0 text-base font-medium text-ink">
          Payments held back
        </h2>
      </div>
      {riskRows.map((x) => {
        const isBlocked = x.status === "blocked";
        const label = (x.failed && RISK_REASON[x.failed]) || x.failed || "";
        return (
          <Link
            key={x.id}
            href={routes.invoice(x.id)}
            aria-label={`${label}, ${x.vendor} ${x.number}, ${x.cur} ${fmt(x.total)}${isBlocked ? ", already blocked" : ""}. Open invoice.`}
            className="row grid min-h-14 grid-cols-[20px_minmax(0,1fr)_auto_16px] items-center gap-3 border-b border-[rgba(23,23,23,0.10)] bg-surface px-5 py-2 text-body no-underline"
          >
            <XCircle size={20} width={1.5} stroke={isBlocked ? "#525252" : "#b42318"} />
            <span className="flex min-w-0 flex-col gap-1">
              <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <span className="text-sm font-medium text-ink">{label}</span>
                {isBlocked && (
                  <span className="rounded-lg border border-[#d4d4d4] px-2 text-xs text-muted">Blocked 3 Dec</span>
                )}
              </span>
              <span className="text-[13px] text-muted">
                {x.vendor} · <span className="mono text-xs">{x.number}</span>
              </span>
              <span aria-hidden="true" className="block h-0.5 max-w-[320px] bg-hover">
                <span
                  className="block h-0.5"
                  style={{ width: `${Math.round((chf(x) / maxRisk) * 100)}%`, background: isBlocked ? "#d4d4d4" : "#b42318" }}
                />
              </span>
            </span>
            <span className="num flex flex-col items-end text-right whitespace-nowrap">
              <span
                className={`text-sm font-medium ${isBlocked ? "text-muted line-through decoration-[#d4d4d4]" : "text-ink"}`}
              >
                <span className="font-normal text-muted">{x.cur}</span> {fmt(x.total)}
              </span>
              <span className="text-xs text-muted">{x.cur === "EUR" ? `≈ CHF ${fmt(chf(x))}` : ""}</span>
            </span>
            <Chevron stroke="#525252" />
          </Link>
        );
      })}
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-3 pb-3.5">
        <span className="text-[13px] text-muted">Total open</span>
        <span className="num border-t-[3px] border-double border-body pt-0.5 text-base font-medium whitespace-nowrap text-ink">
          CHF {atRiskFmt}
        </span>
      </div>
    </section>
  );
}

function DueSoon() {
  return (
    <section aria-labelledby="due-h" className={CARD}>
      <div className={HEAD}>
        <h2 id="due-h" className="m-0 text-base font-medium text-ink">
          Due this week
        </h2>
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[600px]">
          <div
            aria-hidden="true"
            className={`${DUE_COLS} h-9 border-b border-[rgba(23,23,23,0.10)] bg-page text-[13px] font-medium text-muted`}
          >
            <span>Due</span>
            <span>Days left</span>
            <span>Vendor</span>
            <span>Machine says</span>
            <span className="text-right">Amount</span>
            <span />
          </div>
          {dueRows.map(({ x, left }) => {
            const b = BADGE[x.decision];
            const leftLabel = dueText(x.due);
            return (
              <Link
                key={x.id}
                href={routes.invoice(x.id)}
                aria-label={`${x.vendor}, due ${dayMonth(x.due, false)}, ${leftLabel}, machine says ${b[0]}, ${x.cur} ${fmt(x.total)}`}
                className={`${DUE_COLS} row min-h-11 border-b border-[rgba(23,23,23,0.10)] bg-surface text-body no-underline`}
              >
                <span className="num text-[13px]">{dmy(x.due)}</span>
                <span className={`text-[13px] ${left <= 1 ? "font-medium text-stop" : "text-body"}`}>{leftLabel}</span>
                <span className="min-w-0 overflow-hidden text-sm text-ellipsis whitespace-nowrap text-ink">{x.vendor}</span>
                <span>
                  <span
                    className="inline-flex items-center gap-[5px] rounded-lg py-0.5 pr-2.5 pl-2 text-xs font-medium whitespace-nowrap"
                    style={{ color: b[1], background: b[2] }}
                  >
                    {x.decision === "pay" && <CheckCircle size={14} width={2} />}
                    {x.decision === "not_pay" && <XCircle size={14} width={2} />}
                    {x.decision === "review" && <AlertCircle size={14} width={2} />}
                    {b[0]}
                  </span>
                </span>
                <span className="num text-right text-sm font-medium whitespace-nowrap text-ink">
                  <span className="font-normal text-muted">{x.cur}</span> {fmt(x.total)}
                </span>
                <Chevron stroke="#525252" />
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function InboxZero() {
  return (
    <section aria-labelledby="zero-h" className={`${CARD} flex flex-col items-center gap-4 px-6 pt-12 pb-11 text-center`}>
      <div
        aria-hidden="true"
        className="inline-flex -rotate-6 flex-col items-center rounded-md border-2 border-[#166534] px-[18px] py-2.5 text-[#166534] opacity-90"
      >
        <span className="text-lg leading-6 font-semibold">All caught up</span>
        <span className="num text-xs">4 Dec 2026 · 11:48</span>
      </div>
      <h2 id="zero-h" className="m-0 mt-2 text-xl font-medium text-ink">
        Inbox zero
      </h2>
      <p className="m-0 max-w-[460px] text-sm text-body">
        5 in the 14:00 run · 4 blocked · 1 waiting on a PO
      </p>
      <div className="mt-1 flex flex-wrap justify-center gap-3">
        <Link
          href={routes.audit}
          className="btn-s box-border inline-flex min-h-11 items-center rounded-lg border border-[#d4d4d4] bg-surface px-5 text-sm font-medium text-body no-underline"
        >
          Today&apos;s decisions
        </Link>
        <Link href={routes.inbox} className="lnk inline-flex min-h-11 items-center text-sm font-medium">
          Open inbox
        </Link>
      </div>
    </section>
  );
}
