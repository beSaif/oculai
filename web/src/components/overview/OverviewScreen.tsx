"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { FX_EUR_CHF } from "@/lib/constants";
import { SOURCES } from "@/lib/dataset";
import { useDataset } from "@/lib/dataset-store";
import { fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import { AlertCircle, ArrowRight, CheckCircle, Chevron, XCircle } from "./icons";
import { overviewOf, reasonKey, reasonLabel, type Money, type Overview } from "./model";
import { OverviewLoading } from "./OverviewLoading";
import { QuarterChart } from "./QuarterChart";

const CARD = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface";
const HEAD = "flex flex-wrap items-baseline justify-between gap-2 border-b border-[rgba(23,23,23,0.10)] px-5 pt-4 pb-3";
const LARGEST = 6;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The overview of the data set chosen in Settings (Main.dc.html). */
export function OverviewScreen() {
  const params = useSearchParams();
  const loading = params.get("view") === "loading";
  const S = useDataset();
  const o = useMemo(() => overviewOf(S), [S]);

  return (
    <main className="mx-auto box-border flex max-w-[1520px] flex-col gap-6 px-8 pt-6 pb-12 max-[960px]:p-4">
      {loading ? <OverviewLoading /> : <Ready o={o} source={S.source} />}
    </main>
  );
}

function Ready({ o, source }: { o: Overview; source: "train" | "test" }) {
  const src = SOURCES.find((s) => s.key === source) ?? SOURCES[0];
  const done = o.open.length === 0;
  const decided = o.released.length + o.blocked.length;

  const tiles = [
    {
      label: "Open",
      value: o.open.length,
      sub: decided
        ? `${o.released.length} released · ${o.blocked.length} blocked by you`
        : `of ${o.total} · none decided yet`,
      href: routes.inbox,
      tone: "",
    },
    {
      label: "Pay",
      value: o.openPay.n,
      sub: `CHF ${fmt(o.openPay.chf)} open`,
      href: `${routes.inbox}?tab=pay`,
      tone: "green",
    },
    {
      label: "Don't pay",
      value: o.openNot.n,
      sub: `CHF ${fmt(o.openNot.chf)} held back`,
      href: `${routes.inbox}?tab=dontpay`,
      tone: "red",
    },
    o.model
      ? {
          label: "Model wrong",
          value: o.model.wrong,
          sub: `of ${o.total} decisions · ${o.model.misread} with a misread field`,
          href: `${routes.inbox}?tab=wrong`,
          tone: "amber",
        }
      : {
          label: "Decided by you",
          value: decided,
          sub: `${o.released.length} released · ${o.blocked.length} blocked`,
          href: routes.audit,
          tone: "",
        },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Title + CTA */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-[1_1_420px]">
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">{done ? "All caught up." : "Overview"}</h1>
          <p className="m-0 mt-1 text-[13px] leading-5 text-muted">
            {src.label} · {src.n} invoices · {source === "train" ? "answers known" : "model answers only"} ·{" "}
            <Link href={routes.settings} className="lnk">
              Change in Settings
            </Link>
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          {o.nextId && (
            <Link
              href={routes.invoice(o.nextId)}
              className="btn-p box-border inline-flex min-h-11 items-center gap-2 rounded-lg bg-ink px-[22px] text-[15px] font-medium whitespace-nowrap text-white no-underline"
            >
              Review next invoice
              <ArrowRight />
            </Link>
          )}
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
          {done ? <InboxZero o={o} /> : <LargestHeld o={o} />}
          <Reasons o={o} />
        </div>

        {/* Right column */}
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-6">
          <Amounts o={o} />
          {o.model && <ModelCard o={o} />}
          <QuarterChart periods={o.periods} undated={o.undated} />
        </div>
      </div>
    </div>
  );
}

/** The largest open Don't-pay invoices, each opening its page. */
function LargestHeld({ o }: { o: Overview }) {
  const rows = o.largestNot.slice(0, LARGEST);
  const max = rows[0]?.row.chf || 1;
  return (
    <section aria-labelledby="risk-h" className={CARD}>
      <div className={HEAD}>
        <h2 id="risk-h" className="m-0 text-base font-medium text-ink">
          Largest payments held back
        </h2>
        <span className="num text-[13px] text-muted">
          {rows.length} of {o.openNot.n} open
        </span>
      </div>
      {rows.length === 0 && <p className="m-0 px-5 py-4 text-sm text-body">No open invoice is marked Don&apos;t pay.</p>}
      {rows.map(({ v, row: x }) => {
        const label = v.failing[0]?.short ?? reasonLabel(reasonKey(v), v.split);
        return (
          <Link
            key={x.id}
            href={routes.invoice(x.id)}
            aria-label={`${label}, ${x.vendor} ${x.number}, ${x.cur} ${fmt(x.total)}. Open invoice.`}
            className="row grid min-h-14 grid-cols-[20px_minmax(0,1fr)_auto_16px] items-center gap-3 border-b border-[rgba(23,23,23,0.10)] bg-surface px-5 py-2 text-body no-underline"
          >
            <XCircle size={20} width={1.5} stroke="#b42318" />
            <span className="flex min-w-0 flex-col gap-1">
              <span className="text-sm font-medium text-ink">{label}</span>
              <span className="truncate text-[13px] text-muted">
                {x.vendor} · <span className="mono text-xs">{x.number}</span>
              </span>
              <span aria-hidden="true" className="block h-0.5 max-w-[320px] bg-hover">
                <span className="block h-0.5 bg-[#b42318]" style={{ width: `${Math.round((x.chf / max) * 100)}%` }} />
              </span>
            </span>
            <span className="num flex flex-col items-end text-right whitespace-nowrap">
              <span className="text-sm font-medium text-ink">
                <span className="font-normal text-muted">{x.cur}</span> {fmt(x.total)}
              </span>
              <span className="text-xs text-muted">{x.cur === "EUR" ? `≈ CHF ${fmt(x.chf)}` : ""}</span>
            </span>
            <Chevron stroke="#525252" />
          </Link>
        );
      })}
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-3 pb-3.5">
        <Link href={`${routes.inbox}?tab=dontpay`} className="lnk text-[13px]">
          All {o.openNot.n} open Don&apos;t pay
        </Link>
        <span className="num border-t-[3px] border-double border-body pt-0.5 text-base font-medium whitespace-nowrap text-ink">
          CHF {fmt(o.openNot.chf)}
        </span>
      </div>
    </section>
  );
}

/** Why invoices are Don't pay, most common first. */
function Reasons({ o }: { o: Overview }) {
  const max = o.reasons[0]?.n || 1;
  return (
    <section aria-labelledby="why-h" className={CARD}>
      <div className={HEAD}>
        <h2 id="why-h" className="m-0 text-base font-medium text-ink">
          Why invoices are Don&apos;t pay
        </h2>
        <span className="num text-[13px] text-muted">
          {plural(o.not.n, "invoice", "invoices")} · first failing check
        </span>
      </div>
      {o.reasons.length === 0 && <p className="m-0 px-5 py-4 text-sm text-body">No invoice in this set is Don&apos;t pay.</p>}
      {o.reasons.map((r) => (
        <Link
          key={r.key}
          href={`${routes.inbox}?tab=dontpay`}
          aria-label={`${r.label}: ${plural(r.n, "invoice", "invoices")}, CHF ${fmt(r.chf)}. Open Don't pay in the inbox.`}
          className="row grid min-h-12 grid-cols-[minmax(0,1fr)_48px_auto_16px] items-center gap-3 border-b border-[rgba(23,23,23,0.10)] bg-surface px-5 py-2 text-body no-underline last:border-b-0"
        >
          <span className="flex min-w-0 flex-col gap-1">
            <span className="text-sm text-ink">{r.label}</span>
            <span aria-hidden="true" className="block h-0.5 max-w-[320px] bg-hover">
              <span className="block h-0.5 bg-[#b42318]" style={{ width: `${Math.round((r.n / max) * 100)}%` }} />
            </span>
          </span>
          <span className="num text-right text-sm font-medium text-ink">{r.n}</span>
          <span className="num text-right text-[13px] whitespace-nowrap text-muted">CHF {fmt(r.chf)}</span>
          <Chevron stroke="#525252" />
        </Link>
      ))}
    </section>
  );
}

/** Pay against Don't pay, for the whole set, in both currencies. */
function Amounts({ o }: { o: Overview }) {
  const line = (label: string, m: Money, color: string) => (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 border-b border-[rgba(23,23,23,0.10)] px-5 py-3 last:border-b-0">
      <span className="flex items-center gap-1.5 text-sm font-medium text-ink">
        <span aria-hidden="true" className="size-2.5" style={{ background: color }} />
        {label} · <span className="num">{m.n}</span>
      </span>
      <span className="num text-right text-sm font-medium whitespace-nowrap text-ink">CHF {fmt(m.chf)}</span>
      <span className="num col-span-2 text-[13px] text-muted">
        CHF {fmt(m.chfOnly)} + EUR {fmt(m.eur)}
      </span>
    </div>
  );
  return (
    <section aria-labelledby="amt-h" className={CARD}>
      <div className={HEAD}>
        <h2 id="amt-h" className="m-0 text-base font-medium text-ink">
          All {o.total} invoices
        </h2>
        <span className="num text-[13px] text-muted">EUR at {FX_EUR_CHF.toFixed(2)} CHF</span>
      </div>
      {line("Pay", o.pay, "#166534")}
      {line("Don't pay", o.not, "#b42318")}
    </section>
  );
}

/** Train only: how often the model's decision was not the right one. */
function ModelCard({ o }: { o: Overview }) {
  const m = o.model!;
  const rows: Array<readonly [string, number]> = [
    ["Said Pay, should not be paid", m.wouldPay],
    ["Said Don't pay, should be paid", m.wouldBlock],
    ["Read at least one field wrong", m.misread],
  ];
  return (
    <section aria-labelledby="model-h" className={CARD}>
      <div className={HEAD}>
        <h2 id="model-h" className="m-0 text-base font-medium text-ink">
          The model on the train set
        </h2>
        <span className="num text-[13px] text-muted">
          {m.wrong} of {o.total} decisions wrong
        </span>
      </div>
      {rows.map(([label, n]) => (
        <div
          key={label}
          className="flex items-baseline justify-between gap-3 border-b border-[rgba(23,23,23,0.10)] px-5 py-2.5 text-sm text-body"
        >
          <span>{label}</span>
          <span className="num font-medium text-ink">{n}</span>
        </div>
      ))}
      <div className="px-5 pt-3 pb-3.5">
        <Link href={`${routes.inbox}?tab=wrong`} className="lnk text-[13px]">
          See the {plural(m.wrong, "wrong call", "wrong calls")} in the inbox
        </Link>
      </div>
    </section>
  );
}

function InboxZero({ o }: { o: Overview }) {
  return (
    <section aria-labelledby="zero-h" className={`${CARD} flex flex-col items-center gap-4 px-6 pt-12 pb-11 text-center`}>
      <div
        aria-hidden="true"
        className="inline-flex -rotate-6 flex-col items-center rounded-md border-2 border-[#166534] px-[18px] py-2.5 text-[#166534] opacity-90"
      >
        <span className="text-lg leading-6 font-semibold">All caught up</span>
      </div>
      <h2 id="zero-h" className="m-0 mt-2 text-xl font-medium text-ink">
        Inbox zero
      </h2>
      <p className="num m-0 max-w-[460px] text-sm text-body">
        {o.released.length} released · {o.blocked.length} blocked
      </p>
      <div className="mt-1 flex flex-wrap justify-center gap-3">
        <Link
          href={routes.audit}
          className="btn-s box-border inline-flex min-h-11 items-center rounded-lg border border-[#d4d4d4] bg-surface px-5 text-sm font-medium text-body no-underline"
        >
          Your decisions
        </Link>
        <Link href={routes.inbox} className="lnk inline-flex min-h-11 items-center text-sm font-medium">
          Open inbox
        </Link>
      </div>
    </section>
  );
}
