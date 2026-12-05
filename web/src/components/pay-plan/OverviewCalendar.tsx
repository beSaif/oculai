"use client";

import Link from "next/link";
import { findDoc, sourceLabel, vendorHistory, viewOf, type DocCheckKey } from "@/lib/dataset";
import { useDataset, useRows } from "@/lib/dataset-store";
import { dmy, fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import "./pay-plan.css";

const RULE_LABELS: Record<DocCheckKey, string> = {
  vendor: "Unknown or missing vendor UID",
  duplicate: "Duplicate already-paid invoice",
  blacklist: "Blacklisted vendor, UID or IBAN",
  iban: "Invalid IBAN checksum or mismatch",
  amounts: "Printed VAT math or amount error",
  complete: "Missing required header field",
  reference: "Invalid QR / RF payment reference",
  dates: "Due date before issue date",
};

/** Real-data Risk, Shield & Historical Spend-Spike Overview over the active dataset. */
export function OverviewScreen() {
  const S = useDataset();
  const rows = useRows();
  const srcLabel = sourceLabel(S.source);

  const safe = rows.filter((r) => r.decision === "pay");
  const blocked = rows.filter((r) => r.decision === "not_pay");
  const safeChf = safe.reduce((s, r) => s + r.chf, 0);
  const blockedChf = blocked.reduce((s, r) => s + r.chf, 0);
  const overdueN = rows.filter((r) => r.risks.overdue).length;
  const dueSoonN = rows.filter((r) => r.risks.dueSoon).length;

  // Breakdown of blocked invoices & CHF by primary failing policy check.
  const byRule = new Map<string, { label: string; count: number; chf: number }>();
  for (const r of blocked) {
    const k = r.failed ?? "complete";
    const prev = byRule.get(k) ?? { label: RULE_LABELS[k] ?? k, count: 0, chf: 0 };
    prev.count += 1;
    prev.chf += r.chf;
    byRule.set(k, prev);
  }
  const ruleBars = [...byRule.values()].sort((a, b) => b.count - a.count || b.chf - a.chf);
  const maxRuleCount = Math.max(1, ...ruleBars.map((x) => x.count));

  // Real historical spend spikes: compare current invoice against ElsinoreDB paid_invoices vendor avg (>= 2 past bills).
  const spikes = rows
    .map((r) => {
      const doc = findDoc(r.id);
      if (!doc) return null;
      const v = viewOf(doc.rec, doc.split, S.edits[r.id]);
      const hist = vendorHistory(v.flat.uid);
      if (!hist || hist.count < 2 || hist.avgChf <= 0 || r.chf <= 0) return null;
      const ratio = r.chf / hist.avgChf;
      if (ratio < 2.0) return null;
      return { r, histCount: hist.count, avgChf: hist.avgChf, ratio };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.ratio - a.ratio);

  // Real due-date maturity buckets (zero fake dates).
  const buckets = [
    {
      label: "Overdue · 2024–2025",
      items: rows.filter((r) => (r.ds.due ?? "9999") < "2026-01-01"),
      tone: "pp-red",
    },
    {
      label: "Overdue · Jan–14 May 2026",
      items: rows.filter((r) => {
        const d = r.ds.due ?? "";
        return d >= "2026-01-01" && d < "2026-05-15";
      }),
      tone: "pp-red",
    },
    {
      label: "Due <= 14d · 15–29 May 2026",
      items: rows.filter((r) => r.risks.dueSoon),
      tone: "",
    },
    {
      label: "Upcoming · 30 May–Aug 2026",
      items: rows.filter((r) => (r.ds.due ?? "") > "2026-05-29"),
      tone: "",
    },
  ];
  const maxBucketChf = Math.max(1, ...buckets.map((b) => b.items.reduce((s, x) => s + x.chf, 0)));

  return (
    <main className="pp mx-auto box-border max-w-[1520px] px-8 pt-6 pb-24 max-[720px]:p-4 max-[720px]:pb-24">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">Overview</h1>
          <p className="m-0 mt-1 text-sm text-muted">
            {srcLabel} ({rows.length} invoices) · real rule blocks, vendor spend-spike checks against 632 paid bills, and due-date maturity (ref 15.05.2026).
          </p>
        </div>
        <Link href={routes.inbox} className="pp-btn pp-btn-s no-underline">
          Open Invoices →
        </Link>
      </div>

      {/* Top 4 summary cards */}
      <div className="mb-4 grid grid-cols-4 gap-3 max-[1000px]:grid-cols-2 max-[640px]:grid-cols-1">
        <div className="pp-card px-4 py-3.5">
          <div className="text-xs font-medium text-stop">Blocked by checks</div>
          <div className="num mt-1 text-xl leading-7 font-medium text-ink">CHF {fmt(blockedChf)}</div>
          <div className="num text-xs text-muted">{blocked.length} of {rows.length} invoices stopped</div>
        </div>
        <div className="pp-card px-4 py-3.5">
          <div className="text-xs font-medium text-[#166534]">Approved (Pay)</div>
          <div className="num mt-1 text-xl leading-7 font-medium text-ink">CHF {fmt(safeChf)}</div>
          <div className="num text-xs text-muted">{safe.length} ready in Pay plan</div>
        </div>
        <div className="pp-card px-4 py-3.5">
          <div className="text-xs font-medium text-muted">Payment timing urgency</div>
          <div className="num mt-1 text-xl leading-7 font-medium text-ink">{overdueN} overdue</div>
          <div className="num text-xs text-muted">{dueSoonN} due within 14 days</div>
        </div>
        <div className="pp-card px-4 py-3.5">
          <div className="text-xs font-medium text-muted">Vendor spend spikes (≥ 2×)</div>
          <div className="num mt-1 text-xl leading-7 font-medium text-ink">{spikes.length} flagged</div>
          <div className="num text-xs text-muted">vs vendor average in 632 paid_invoices</div>
        </div>
      </div>

      {/* Due-date maturity across actual dataset dates */}
      <section aria-labelledby="ov-mat" className="pp-card pp-budget">
        <div className="pp-head">
          <div>
            <h2 id="ov-mat" className="pp-h">Due-date maturity across real invoices</h2>
            <p className="pp-p">Real extracted due dates across the active {srcLabel.toLowerCase()}, grouped relative to 15.05.2026.</p>
          </div>
        </div>
        <div className="pp-weeks">
          {buckets.map((b) => {
            const totalChf = b.items.reduce((s, x) => s + x.chf, 0);
            const blockedN = b.items.filter((x) => x.decision === "not_pay").length;
            const pct = Math.min(100, Math.round((totalChf / maxBucketChf) * 100));
            return (
              <div key={b.label} className="pp-wk">
                <div className={`pp-wk-l ${b.tone}`}>{b.label}</div>
                <div className="num text-base font-medium text-ink">{b.items.length} invoices</div>
                <div className="pp-bar" aria-hidden="true">
                  <i className="pp-seg pp-seg-s" style={{ width: `${pct}%` }} />
                </div>
                <div className="pp-wk-f num">
                  <span>CHF {fmt(totalChf)}</span>
                  <span>{blockedN} blocked</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="pp-side">
        {/* Blocked breakdown by failing rule */}
        <section aria-labelledby="ov-blk" className="pp-card">
          <div className="pp-head">
            <div>
              <h2 id="ov-blk" className="pp-h">Why money was blocked ({blocked.length})</h2>
              <p className="pp-p">Every refusal traced directly to ElsinoreDB, Swiss QR/IBAN, dates, or Stage-2 VAT checks.</p>
            </div>
            <Link href={`${routes.inbox}?tab=dontpay`} className="pp-btn pp-btn-s no-underline">
              Inspect Don&apos;t pay
            </Link>
          </div>
          <ul className="m-0 list-none px-5 pb-4">
            {ruleBars.map((rb) => (
              <li key={rb.label} className="border-t border-[rgba(23,23,23,0.06)] py-2.5">
                <div className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
                  <span className="font-medium text-ink">{rb.label}</span>
                  <span className="num text-muted">
                    {rb.count} · CHF {fmt(rb.chf)}
                  </span>
                </div>
                <div className="pp-bar" aria-hidden="true">
                  <i className="pp-seg pp-seg-s" style={{ width: `${Math.round((rb.count / maxRuleCount) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Vendor historical spend-spike radar */}
        <section aria-labelledby="ov-spk" className="pp-card">
          <div className="pp-head">
            <div>
              <h2 id="ov-spk" className="pp-h">Historical spend spikes ({spikes.length})</h2>
              <p className="pp-p">Bills at least 2× higher than that vendor&apos;s average across 632 past payments.</p>
            </div>
          </div>
          <ul className="pp-out max-h-[380px] overflow-auto">
            {spikes.slice(0, 12).map(({ r, histCount, avgChf, ratio }) => (
              <li key={r.id}>
                <Link href={routes.invoice(r.id)} className="pp-v truncate">
                  {r.vendor}
                  <span className="pp-sub num">
                    {r.number} · {histCount} past avg CHF {fmt(avgChf)}
                  </span>
                </Link>
                <span className="num text-right font-medium text-ink">
                  {r.cur} {fmt(r.total)}
                  <span className="pp-sub">{ratio.toFixed(1)}× avg · {r.ds.due ? dmy(r.ds.due) : "—"}</span>
                </span>
                <span className="text-xs font-medium text-review">
                  {r.decision === "pay" ? "Pay · spike" : r.ds.issue}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
