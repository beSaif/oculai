"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { DEFAULT_SETTINGS } from "@/data/settings";
import { findDoc, sourceLabel, vendorHistory, viewOf, type DocRow, type DocView } from "@/lib/dataset";
import { useDataset, useRows } from "@/lib/dataset-store";
import { dmy, fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import { generatePain001Xml, paymentChannel } from "./pain001";
import "./pay-plan.css";

interface RankedItem {
  row: DocRow;
  view: DocView;
  channel: string;
  spikeRatio: number | null;
  score: number;
  inCap: boolean;
  cumChf: number;
}

/** Real-data Pay plan: prioritizes verified Pay bills, tracks CHF/EUR exposure, and exports ISO 20022 pain.001 XML. */
export function PayPlanScreen() {
  const S = useDataset();
  const rows = useRows();
  const [wDue, setWDue] = useState(70);
  const [overdueFirst, setOverdueFirst] = useState(true);
  const [capChf, setCapChf] = useState(() => (S.source === "test" ? 5000000 : 8000000));
  const [exportNote, setExportNote] = useState("");

  const { ranked, held, payChf, payEur, payableItems, attention } = useMemo(() => {
    const payRows = rows.filter((r) => r.decision === "pay");
    const heldRows = rows.filter((r) => r.decision === "not_pay").sort((a, b) => a.dueDays - b.dueDays || b.chf - a.chf);

    const chfOnly = payRows.filter((r) => r.cur === "CHF").reduce((s, r) => s + r.total, 0);
    const eurOnly = payRows.filter((r) => r.cur === "EUR").reduce((s, r) => s + r.total, 0);
    const maxAmt = Math.max(1, ...payRows.map((r) => r.chf));

    const scored = payRows
      .map((row) => {
        const doc = findDoc(row.id);
        const view = doc ? viewOf(doc.rec, doc.split, S.edits[row.id]) : null;
        if (!view) return null;
        const hist = vendorHistory(view.flat.uid);
        const spikeRatio = hist && hist.count >= 2 && hist.avgChf > 0 ? row.chf / hist.avgChf : null;
        const urgScore = row.dueDays < 0 ? 100 : Math.max(0, Math.min(100, Math.round(100 - row.dueDays * 1.2)));
        const amtScore = Math.min(100, Math.round((row.chf / maxAmt) * 100));
        const score = Math.round((wDue * urgScore + (100 - wDue) * amtScore) / 100);
        return {
          row,
          view,
          channel: paymentChannel(view),
          spikeRatio,
          score,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => {
        if (overdueFirst && a.row.risks.overdue !== b.row.risks.overdue) return a.row.risks.overdue ? -1 : 1;
        if (b.score !== a.score) return b.score - a.score;
        return a.row.dueDays - b.row.dueDays;
      });

    let running = 0;
    const rankedList: RankedItem[] = [];
    for (const item of scored) {
      const fits = running + item.row.chf <= capChf;
      if (fits) running += item.row.chf;
      rankedList.push({ ...item, inCap: fits, cumChf: running });
    }

    const attn = rankedList.filter((x) => x.spikeRatio != null && x.spikeRatio >= 2.0);
    const eligibleXml = rankedList.filter((x) => x.inCap && !!x.view.flat.iban);

    return {
      ranked: rankedList,
      held: heldRows,
      payChf: chfOnly,
      payEur: eurOnly,
      payableItems: eligibleXml,
      attention: attn,
    };
  }, [rows, S.edits, wDue, overdueFirst, capChf]);

  const totalApprovedChf = ranked.reduce((s, x) => s + x.row.chf, 0);
  const selectedChf = payableItems.reduce((s, x) => s + x.row.chf, 0);

  const downloadPain001 = () => {
    const xml = generatePain001Xml(
      payableItems.map((x) => ({ v: x.view, total: x.row.total, cur: x.row.cur })),
      "Elsinore Research AG",
      DEFAULT_SETTINGS.debtorIban,
    );
    const fname = `pain001_${S.source}_15-05-2026.xml`;
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([xml], { type: "application/xml" }));
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      /* blocked download ignored */
    }
    setExportNote(`Generated ${fname} · ${payableItems.length} transactions · CHF ${fmt(selectedChf)} (${held.length} blocked bills excluded)`);
  };

  return (
    <main className="pp mx-auto box-border max-w-[1520px] px-8 pt-6 pb-24 max-[720px]:p-4 max-[720px]:pb-24">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">Pay plan</h1>
          <p className="m-0 mt-1 text-sm text-muted">
            {sourceLabel(S.source)} · {ranked.length} approved invoices (CHF {fmt(totalApprovedChf)}), ranked overdue-first with ISO 20022{" "}
            <code className="mono text-xs">pain.001.001.09</code> export.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="pp-weights" aria-label="Priority weights">
            <span>Priority =</span>
            <b>{wDue}% due</b>
            <input
              type="range"
              min={30}
              max={90}
              step={5}
              value={wDue}
              aria-label="Weight of due date"
              onChange={(e) => setWDue(+e.target.value)}
            />
            <b>{100 - wDue}% amount</b>
          </div>
          <button
            type="button"
            onClick={() => setOverdueFirst((v) => !v)}
            aria-pressed={overdueFirst}
            className={`pp-btn ${overdueFirst ? "pp-btn-p" : "pp-btn-s"}`}
          >
            {overdueFirst ? "Overdue locked first" : "Weighted order only"}
          </button>
        </div>
      </div>

      {/* Batch budget & FX split */}
      <section aria-labelledby="pp-bud" className="pp-card pp-budget">
        <div className="pp-head">
          <div>
            <h2 id="pp-bud" className="pp-h">Batch cap &amp; FX liquidity</h2>
            <p className="pp-p">Only verified Pay invoices enter the batch. Blocked invoices never pass the compliance gate.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="pp-cap" className="text-[13px] font-medium text-ink">Batch cap (CHF)</label>
            <span className="pp-in">
              <span>CHF</span>
              <input
                id="pp-cap"
                type="number"
                step={250000}
                min={0}
                value={capChf}
                onChange={(e) => setCapChf(Math.max(0, Number(e.target.value) || 0))}
                className="!w-[110px]"
              />
            </span>
            <button
              type="button"
              onClick={downloadPain001}
              disabled={payableItems.length === 0}
              className="pp-btn pp-btn-p"
            >
              Export pain.001 XML ({payableItems.length})
            </button>
          </div>
        </div>

        {exportNote && (
          <div role="status" className="mx-5 mb-3 rounded-md border border-[#bbf7d0] bg-[#f0fdf4] px-3 py-2 text-xs font-medium text-[#166534]">
            {exportNote}
          </div>
        )}

        <div className="pp-weeks !grid-cols-3 max-[900px]:!grid-cols-1">
          <div className="pp-wk">
            <div className="pp-wk-l">Selected in this batch</div>
            <div className="num text-base font-medium text-ink">CHF {fmt(selectedChf)}</div>
            <div className="pp-bar">
              <i className="pp-seg pp-seg-s" style={{ width: `${totalApprovedChf ? Math.min(100, Math.round((selectedChf / totalApprovedChf) * 100)) : 0}%` }} />
            </div>
            <div className="pp-wk-f num">
              <span>{payableItems.length} of {ranked.length} approved</span>
              <span>cap CHF {fmt(capChf)}</span>
            </div>
          </div>
          <div className="pp-wk">
            <div className="pp-wk-l">Domestic CHF exposure</div>
            <div className="num text-base font-medium text-ink">CHF {fmt(payChf)}</div>
            <div className="pp-bar">
              <i className="pp-seg pp-seg-s" style={{ width: `${totalApprovedChf ? Math.min(100, Math.round((payChf / totalApprovedChf) * 100)) : 0}%` }} />
            </div>
            <div className="pp-wk-f num">
              <span>{ranked.filter((x) => x.row.cur === "CHF").length} CHF bills</span>
              <span>QR-IBAN / IBAN</span>
            </div>
          </div>
          <div className="pp-wk">
            <div className="pp-wk-l">Euro EUR exposure (× 0.94)</div>
            <div className="num text-base font-medium text-ink">EUR {fmt(payEur)}</div>
            <div className="pp-bar">
              <i className="pp-seg" style={{ width: `${totalApprovedChf ? Math.min(100, Math.round(((payEur * 0.94) / totalApprovedChf) * 100)) : 0}%` }} />
            </div>
            <div className="pp-wk-f num">
              <span>{ranked.filter((x) => x.row.cur === "EUR").length} EUR bills</span>
              <span>≈ CHF {fmt(payEur * 0.94)}</span>
            </div>
          </div>
        </div>
      </section>

      <div className="pp-cols">
        <section aria-labelledby="pp-q" className="pp-card pp-queue">
          <div className="pp-head">
            <div>
              <h2 id="pp-q" className="pp-h">
                Approved payout queue <span className="mono text-[13px] text-muted">{ranked.length}</span>
              </h2>
              <p className="pp-p">Top invoices included in the CHF {fmt(capChf)} batch are highlighted first; remaining bills wait for the next batch.</p>
            </div>
          </div>
          <div className="pp-grid pp-th">
            <span>#</span>
            <span>Vendor and invoice</span>
            <span>Due date</span>
            <span className="text-right">Amount</span>
            <span>Priority</span>
            <span>Channel &amp; risk notes</span>
            <span className="text-right">Batch status</span>
          </div>
          <ol className="pp-list">
            {ranked.map((x, idx) => (
              <li key={x.row.id} className={`pp-row ${x.inCap ? "is-sched" : ""}`}>
                <div className="pp-grid">
                  <span className="pp-rank mono">{idx + 1}</span>
                  <span className="min-w-0 truncate">
                    <Link href={routes.invoice(x.row.id)} className="pp-v block truncate">
                      {x.row.vendor}
                    </Link>
                    <span className="pp-sub mono">{x.row.number}</span>
                  </span>
                  <span>
                    <span className="num">{x.row.ds.due ? dmy(x.row.ds.due) : "—"}</span>
                    <span className={`pp-sub num ${x.row.risks.overdue ? "pp-red" : ""}`}>
                      {x.row.risks.overdue ? `Overdue ${Math.abs(x.row.dueDays)}d` : x.row.risks.dueSoon ? `Due ${x.row.dueDays}d` : `In ${x.row.dueDays}d`}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="num pp-amt">
                      {x.row.cur} {fmt(x.row.total)}
                    </span>
                    {x.row.cur === "EUR" && <span className="pp-sub num">≈ CHF {fmt(x.row.chf)}</span>}
                  </span>
                  <span className="pp-score">
                    <span className="pp-meter">
                      <i style={{ width: `${x.score}%` }} />
                    </span>
                    <span className="num mono">{x.score}</span>
                  </span>
                  <span className="text-xs text-muted">
                    <span className="font-medium text-ink">{x.channel}</span>
                    {x.spikeRatio != null && x.spikeRatio >= 2 && (
                      <span className="pp-sub text-[#9a3412]">{x.spikeRatio.toFixed(1)}× vs paid avg</span>
                    )}
                  </span>
                  <span className="pp-act">
                    {x.inCap ? (
                      <span className="pp-done">In batch</span>
                    ) : (
                      <span className="text-xs text-muted">Over cap</span>
                    )}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <aside className="pp-side">
          <section aria-labelledby="pp-attn" className="pp-card">
            <div className="pp-head">
              <div>
                <h2 id="pp-attn" className="pp-h">Review before release ({attention.length})</h2>
                <p className="pp-p">Approved bills that exceed 2× that vendor&apos;s historical paid average.</p>
              </div>
            </div>
            <ul className="pp-out max-h-[340px] overflow-auto">
              {attention.length === 0 && <li className="text-xs text-muted">No flagged Pay invoices.</li>}
              {attention.slice(0, 15).map((x) => (
                <li key={x.row.id}>
                  <Link href={routes.invoice(x.row.id)} className="pp-v truncate">
                    {x.row.vendor}
                    <span className="pp-sub mono">{x.row.number}</span>
                  </Link>
                  <span className="num text-right">{x.row.cur} {fmt(x.row.total)}</span>
                  <span className="text-xs text-[#9a3412]">
                    {x.spikeRatio ? `${x.spikeRatio.toFixed(1)}× spend vs avg` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="pp-o" className="pp-card">
            <div className="pp-head">
              <div>
                <h2 id="pp-o" className="pp-h">
                  Held — excluded from XML <span className="mono text-[13px] text-muted">{held.length}</span>
                </h2>
                <p className="pp-p">Blocked automatically by compliance checks until corrected.</p>
              </div>
            </div>
            <ul className="pp-out max-h-[340px] overflow-auto">
              {held.slice(0, 20).map((x) => (
                <li key={x.id}>
                  <Link href={routes.invoice(x.id)} className="pp-v truncate">
                    {x.vendor}
                  </Link>
                  <span className="num text-right">{x.ds.noTotal ? "—" : `${x.cur} ${fmt(x.total)}`}</span>
                  <span className="pp-sub pp-red">{x.ds.issue}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </main>
  );
}
