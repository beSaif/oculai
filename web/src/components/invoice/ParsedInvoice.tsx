"use client";

import type { ReactNode } from "react";
import type { Ctx } from "./derive";
import { LOW, type FieldKey } from "./engine";
import { actions } from "./store";

/**
 * The invoice rebuilt from the extracted fields (#6). It shows what the system will act
 * on, edits included, laid out like the paper so the two views can be compared.
 */
function V({ c, k, big, mono }: { c: Ctx; k: FieldKey; big?: boolean; mono?: boolean }) {
    const { ev, S } = c;
    const f = ev.byKey[k];
    const low = f.c < LOW;
    const fail = k === c.ff && c.outcome === "not_pay";
    const on = S.hl === k;
    let cls = "rounded-[3px] px-1 -mx-1 ";
    if (fail) cls += "bg-stop-bg text-[#b42318] ring-1 ring-[#b42318] ";
    else if (f.human) cls += "bg-[#eff6ff] text-[#1d4ed8] ring-1 ring-[#bfdbfe] ";
    else if (low) cls += "bg-review-bg text-[#9a3412] ring-1 ring-[#fed7aa] ";
    else cls += "hover:bg-hover ";
    if (on) cls += "outline-2 outline-offset-2 outline-ink outline-solid ";
    return (
      <button
        type="button"
        onClick={() => actions.pick(k)}
        aria-pressed={on}
        aria-label={`${f.label}: ${f.v}${f.human ? ", edited" : ""}`}
        className={`m-0 inline cursor-pointer border-0 bg-transparent p-0 text-left text-inherit [font:inherit] ${big ? "text-[16px] font-semibold" : ""} ${mono ? "font-mono text-[12px]" : ""}`}
      >
        <span className={cls}>{f.v}</span>
        {f.human && <sup className="ml-2.5 font-sans text-[9px] font-semibold tracking-wide text-[#1d4ed8] uppercase">edited</sup>}
      </button>
    );
  }

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] items-baseline gap-3 py-1.5">
      <span className="text-[11px] font-medium tracking-[0.04em] text-subtle uppercase">{label}</span>
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </div>
  );
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-[rgba(23,23,23,0.08)] pt-3 pb-2 first:border-t-0 first:pt-0">
      <h3 className="m-0 mb-1 text-[12px] font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}


export function ParsedInvoice({ c }: { c: Ctx }) {
  const { ev, inv, d } = c;
  const credit = ev.total < 0;

  return (
    <article
      aria-label="Parsed invoice, rebuilt from the extracted fields"
      className="relative mx-auto box-border w-full max-w-[640px] rounded-md bg-white px-9 pt-7 pb-8 font-sans text-[13px] leading-[19px] text-body shadow-[0_1px_2px_rgba(23,23,23,0.08),0_8px_24px_rgba(23,23,23,0.10)] max-[640px]:px-5"
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <div className="text-[11px] font-medium tracking-[0.06em] text-subtle uppercase">{credit ? "Parsed credit note" : "Parsed invoice"}</div>
          <div className="mt-0.5 text-[18px] leading-6 font-semibold text-ink">{ev.byKey.vendor_name.v}</div>
        </div>
        <div className="text-right font-mono text-[11px] leading-4 text-subtle">
          {inv.file}
          <br />
          Apertus v1.5 · {ev.fields.filter((f) => f.human).length} edited
        </div>
      </div>

      <Section title="Issuer">
        <Row label="Name">
          <V c={c} k="vendor_name" />
        </Row>
        <Row label="Address">{d.addr}</Row>
        <Row label="VAT / UID">
          <V c={c} k="vat_id" mono />
        </Row>
      </Section>

      <Section title="Document">
        <Row label="Number">
          <V c={c} k="invoice_number" mono />
        </Row>
        <Row label="Issued on">
          <V c={c} k="invoice_date" />
        </Row>
        <Row label="Due on">
          <V c={c} k="due_date" />
        </Row>
        <Row label="PO">
          <V c={c} k="po_number" mono />
        </Row>
        <Row label="Currency">
          <V c={c} k="currency" />
        </Row>
      </Section>

      <Section title="Amounts">
        <Row label="Subtotal">
          <span className="num">
            <V c={c} k="net_amount" />
          </span>
        </Row>
        <Row label="VAT">
          <span className="num">
            <V c={c} k="vat_amount" />
          </span>
        </Row>
        <Row label="Total">
          <span className="num">
            <V c={c} k="total_amount" big />
          </span>
          {credit && <span className="ml-2 rounded bg-[#faf5ff] px-1.5 py-0.5 text-[11px] font-medium text-[#6b21a8]">negative: credit note</span>}
        </Row>
      </Section>

      <Section title="Payment">
        <Row label="IBAN">
          <V c={c} k="iban" mono />
        </Row>
        <Row label="Bank">{d.bank}</Row>
      </Section>
    </article>
  );
}
