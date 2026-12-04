"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { chf, dayMonth, dmy, fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import type { Ctx } from "./derive";
import { daysBetween, money, r2, short } from "./logic";
import { actions } from "./store";
import { BP, Svg } from "./ui";

const CARD = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-white";
const K = "text-body";
const V = "text-right text-ink";
const VR = "text-right font-semibold text-[#b42318]";
const KB = "font-medium text-ink";

type MathRow = { k: string; v: string; kc: string; vc: string };

function MathBox({ rows }: { rows: MathRow[] }) {
  return (
    <div className={`${CARD} num grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-3 py-2 text-[13px] leading-5`}>
      {rows.map((m) => (
        <span key={m.k} className="contents">
          <span className={m.kc}>{m.k}</span>
          <span className={m.vc}>{m.v}</span>
        </span>
      ))}
    </div>
  );
}

function Dl({ rows }: { rows: { k: string; v: string; vc?: string }[] }) {
  return (
    <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[12px] leading-4">
      {rows.map((m) => (
        <div key={m.k} className="contents">
          <dt className="text-muted">{m.k}</dt>
          <dd className={`m-0 [overflow-wrap:anywhere] ${m.vc ?? "text-ink"}`}>{m.v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The evidence box under the checks: what exactly failed, for each kind of failure. */
export function Evidence({ c }: { c: Ctx }) {
  const { inv, d, am, S, ev } = c;
  const conf = ev.modified;
  if (c.isLoading) return null;

  let title = "";
  let body: ReactNode = null;

  if (ev.ibanFix && c.checks.find((x) => x.key === "iban")?.st === "fail") {
    title = "IBAN misread by OCR";
    const fix = ev.ibanFix;
    body = (
      <div className="flex flex-col gap-2.5">
        <div className="rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-3 py-2 font-mono text-[12px] leading-[20px]">
          <div className="flex gap-3">
            <span className="w-14 flex-none font-sans text-muted">Read</span>
            <span>
              {fix.read.split("").map((ch, i) => (
                <span key={i} className={/[A-Z]/.test(ch) && i > 1 ? "bg-stop-bg font-semibold text-[#b42318]" : ""}>
                  {ch}
                </span>
              ))}
            </span>
          </div>
          <div className="flex gap-3">
            <span className="w-14 flex-none font-sans text-muted">Fixed</span>
            <span>
              {fix.fixed.split("").map((ch, i) => (
                <span key={i} className={fix.read[i] !== ch ? "bg-pay-bg font-semibold text-pay" : ""}>
                  {ch}
                </span>
              ))}
            </span>
          </div>
          <div className="flex gap-3">
            <span className="w-14 flex-none font-sans text-muted">On file</span>
            <span>{d.rec}</span>
          </div>
        </div>
        <div className="text-[12px] leading-4 text-body">
          The fixed IBAN passes the ISO 13616 checksum and is exactly the one on file. We only propose a fix that lands on an IBAN we already pay.
        </div>
        <button
          onClick={() => actions.acceptIbanFix(inv)}
          className="inline-flex min-h-9 items-center justify-center self-start rounded-lg border border-ink bg-ink px-3.5 text-[13px] font-medium text-white"
        >
          Use the fixed IBAN
        </button>
      </div>
    );
  } else if (inv.failed === "iban" && d.rec) {
    title = "Bank details compared";
    const A = d.iban;
    const B = d.rec;
    const DIFF = "bg-stop-bg font-semibold text-[#b42318]";
    let nd = 0;
    const a = A.split("").map((ch, i) => {
      const df = ch !== " " && ch !== B[i];
      if (df) nd++;
      return { ch, df };
    });
    const b = B.split("").map((ch, i) => ({ ch, df: ch !== " " && ch !== A[i] }));
    const called = S.called[inv.id];
    const ibanBox = (chars: { ch: string; df: boolean }[]) => (
      <div className="mt-0.5 font-mono text-[13px] leading-5 break-all whitespace-pre-wrap text-ink">
        {chars.map((x, i) => (
          <span key={i} className={x.df ? DIFF : undefined}>
            {x.ch}
          </span>
        ))}
      </div>
    );
    body = (
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-3">
          <div className={`${CARD} px-3 py-2.5`}>
            <div className="text-[12px] text-muted">On this invoice</div>
            {ibanBox(a)}
            <div className="mt-1 text-[12px] leading-4 text-muted">
              {d.bank} · {d.bankNote}
            </div>
          </div>
          <div className={`${CARD} px-3 py-2.5`}>
            <div className="text-[12px] text-muted">
              Vendor record{" "}
              <Link className="lnk" href={routes.vendors}>
                {inv.vid}
              </Link>
            </div>
            {ibanBox(b)}
            <div className="mt-1 text-[12px] leading-4 text-muted">{d.recBank}</div>
          </div>
        </div>
        <div className="text-[12px] leading-4 text-body">
          {nd} characters differ. Different bank.
        </div>
        <div className={`${CARD} flex flex-col gap-2 p-3`}>
          <div className="flex items-start gap-2.5">
            <Svg size={18} stroke="#262626" style={{ flex: "none", marginTop: 2 }}>
              <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
            </Svg>
            <div className="min-w-0">
              <div className="text-[13px] leading-5 text-ink">Call before you decide: {d.contact}</div>
              <a className="lnk font-mono text-[14px] leading-[22px]" href={"tel:" + d.phone.replace(/ /g, "")}>
                {d.phone}
              </a>
              <div className="text-[12px] leading-4 text-muted">
                From the vendor record. The number printed on the invoice ({d.invPhone}) is not on file, don&apos;t use it.
              </div>
            </div>
          </div>
          <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-[13px] text-ink">
            <input
              type="checkbox"
              checked={!!called}
              onChange={() => actions.toggleCalled(inv)}
              className="m-0 size-[18px] accent-ink"
            />
            Mark supplier called
            {called && <span className="text-[12px] text-muted">· called at {called} by you</span>}
          </label>
        </div>
      </div>
    );
  } else if (inv.failed === "duplicate" && d.prev) {
    title = "Earlier payment with the same details";
    const same = "p-2 font-medium text-[#b42318] num";
    const diff = "p-2 text-ink num";
    const rows = [
      { k: "Invoice no.", a: inv.number, b: inv.number, bc: same },
      { k: "Amount", a: money(inv, inv.total), b: money(inv, inv.total), bc: same },
      { k: "IBAN", a: short(d.iban), b: short(d.iban), bc: same },
      { k: "Invoice date", a: dmy(inv.date), b: dmy(inv.date), bc: same },
      { k: "Received", a: `${dmy(inv.received)} · ${inv.file}`, b: `${dmy(d.prev.received)} · ${d.prev.file}`, bc: diff },
      { k: "Status", a: "Open", b: `Paid ${dmy(d.prev.paid)} by ${d.prev.by}`, bc: diff },
    ];
    body = (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse bg-white text-[12px] leading-4">
          <thead>
            <tr className="text-left text-muted">
              <th scope="col" className="p-2 font-medium" />
              <th scope="col" className="p-2 font-medium">
                This invoice
              </th>
              <th scope="col" className="p-2 font-medium">
                <Link className="lnk" href={routes.audit}>
                  Payment {d.prev.pid}
                </Link>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.k} className="border-t border-[rgba(23,23,23,0.08)]">
                <th scope="row" className="p-2 text-left font-normal whitespace-nowrap text-muted">
                  {r.k}
                </th>
                <td className="num p-2 text-ink">{r.a}</td>
                <td className={r.bc}>{r.b}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 mb-0 text-[12px] leading-4 text-body">
          Same number, amount and IBAN.
        </p>
      </div>
    );
  } else if (inv.failed === "po") {
    title = "Purchase order vs invoice";
    const poAmt = d.poAmt ?? 0;
    const over = inv.total - poAmt;
    const pa = ((poAmt / inv.total) * 100).toFixed(1);
    body = (
      <div className="flex flex-col gap-2.5">
        <div className="grid grid-cols-3 gap-2">
          <div className={`${CARD} px-2.5 py-2`}>
            <div className="text-[12px] text-muted">Approved on {inv.po}</div>
            <div className="num text-[14px] font-medium text-ink">{money(inv, poAmt)}</div>
          </div>
          <div className={`${CARD} px-2.5 py-2`}>
            <div className="text-[12px] text-muted">Invoiced</div>
            <div className="num text-[14px] font-medium text-ink">{money(inv, inv.total)}</div>
          </div>
          <div className="border border-[rgba(192,38,45,0.25)] bg-stop-bg px-2.5 py-2">
            <div className="text-[12px] text-[#b42318]">Over</div>
            <div className="num text-[14px] font-medium text-[#b42318]">
              +{fmt(over)} (+{Math.round((over / poAmt) * 100)}%)
            </div>
          </div>
        </div>
        <div aria-hidden="true" className="flex h-2 rounded-lg border border-[rgba(23,23,23,0.10)] bg-white">
          <span className="block bg-line-strong" style={{ width: pa + "%" }} />
          <span className="block flex-1 bg-[#b42318]" />
        </div>
        <div className="text-[12px] leading-4 text-body">
          Requested by {d.req}. Credit note needed: {money(inv, over)}.
        </div>
      </div>
    );
  } else if (inv.failed === "tamper" && d.meta) {
    title = "Arithmetic and file history";
    const MVR = "font-medium text-[#b42318]";
    body = (
      <div className="flex flex-col gap-3">
        <MathBox
          rows={[
            { k: "Line items", v: fmt(am.net), kc: K, vc: V },
            { k: "VAT 8.1%", v: fmt(am.vat), kc: K, vc: V },
            { k: "Lines + VAT", v: fmt(am.gross), kc: KB, vc: V + " font-medium" },
            { k: "Printed total", v: fmt(inv.total), kc: "text-[#b42318]", vc: VR },
            { k: "Difference", v: fmt(inv.total - am.gross), kc: "text-[#b42318]", vc: VR },
          ]}
        />
        <Dl
          rows={[
            { k: "Created", v: d.meta.created },
            { k: "Modified", v: d.meta.modified, vc: MVR },
            { k: "Changed", v: d.meta.changed, vc: MVR },
            { k: "Fonts", v: d.meta.font },
          ]}
        />
        <div className="text-[12px] leading-4 text-body">
          Ask the supplier for a fresh copy.
        </div>
      </div>
    );
  } else if (inv.failed === "vendor") {
    title = `${inv.vendor} is not in the vendor master`;
    body = (
      <div className="flex flex-col gap-2.5">
        <Dl
          rows={[
            { k: "VAT number", v: `${d.vat}, no match` },
            { k: "IBAN", v: `${d.iban}, not used by any supplier` },
            { k: "PO", v: "None on the invoice, none open for this name" },
            { k: "Amount", v: `${money(inv, inv.total)} ≈ CHF ${fmt(chf(inv))} (at 0.94)` },
            { k: "Payment term", v: `${daysBetween(inv.date, inv.due)} days, due ${dayMonth(inv.due)}` },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={routes.vendors}
            className={`inline-flex min-h-9 items-center gap-2 rounded-lg border border-ink bg-ink px-4 text-[13px] font-medium text-white no-underline ${BP}`}
          >
            <Svg join={false}>
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </Svg>
            Start vendor onboarding
          </Link>
          <span className="text-[12px] text-muted">Onboarding checks the IBAN owner and VAT number before anything is paid.</span>
        </div>
      </div>
    );
  } else if (inv.failed === "totals") {
    title = "Totals compared";
    body = (
      <div className="flex flex-col gap-2.5">
        <MathBox
          rows={[
            { k: "Lines + VAT", v: fmt(am.gross), kc: K, vc: V },
            { k: "Printed total", v: fmt(inv.total), kc: K, vc: V },
            { k: "Difference", v: fmt(r2(inv.total - am.gross)), kc: "text-[#b42318]", vc: VR },
          ]}
        />
        <div className="text-[12px] leading-4 text-body">
          Overridden by M. Steiner, 3 Dec 15:20: “5 Rappen rounding.”
        </div>
      </div>
    );
  } else if (inv.decision === "review" || ev.low.length) {
    const lowKeys = ev.fields.filter((f) => f.c0 < 0.85);
    title = ev.low.length ? `${ev.low.length === 1 ? "One field" : `${ev.low.length} fields`} read below 0.85` : "Fields you checked";
    const amber = "text-[12px] text-[#9a3412]";
    const ok = "text-[12px] text-pay";
    const rows = lowKeys.map((f) => ({ k: f.label, v: f.v, c: f.human ? "checked" : f.c0.toFixed(2), human: f.human }));
    body = (
      <div className="flex flex-col gap-2">
        {rows.map((m) => (
          <div key={m.k} className={`${CARD} flex justify-between gap-3 px-3 py-2 text-[13px]`}>
            <span className="text-body">{m.k}</span>
            <span className="num text-ink">
              {m.v} <span className={m.human ? ok : amber}>{m.c}</span>
            </span>
          </div>
        ))}
        <div className="text-[12px] leading-4 text-body">
          {conf && !ev.low.length
            ? "Checked by you. Logged in the activity."
            : "Blurry photo (OCR 0.79). Check against the paper, then confirm or correct each field in Extracted fields."}
        </div>
      </div>
    );
  }

  if (!body) return null;
  return (
    <div className="mt-2 rounded-lg border border-[rgba(23,23,23,0.10)] bg-page p-4">
      <h3 className="m-0 mb-3 text-[14px] leading-5 font-medium text-ink">{title}</h3>
      {body}
    </div>
  );
}
