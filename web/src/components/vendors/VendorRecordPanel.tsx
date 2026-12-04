import Link from "next/link";
import { INVOICES } from "@/data/invoices";
import type { VendorRecord } from "@/data/vendors";
import { fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import type { CheckKey, Decision } from "@/lib/types";
import { BankTab } from "./BankTab";
import { RISK, type Enriched, type PoView, type Tab } from "./model";
import { BTN_GHOST, FADE, H3, IconExcl, IconNo, IconOk, Pill, type Tone } from "./ui";
import type { SetV, VState } from "./VendorsScreen";

const dd = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

const STATUS_OF = { open: "Open", released: "Released", blocked: "Blocked", overridden: "Overridden by AP lead" } as const;

const DECISION: Record<Decision, [string, Tone]> = {
  pay: ["Pay", "green"],
  review: ["Needs review", "amber"],
  not_pay: ["Don't pay", "red"],
};

function poViews(m: VendorRecord): PoView[] {
  return m.pos.map((p) => {
    const pend = INVOICES.filter((x) => x.po === p.id && x.status === "open" && x.failed !== "duplicate").reduce(
      (a, x) => a + x.total,
      0,
    );
    const usedExtra = INVOICES.filter(
      (x) => x.po === p.id && (x.status === "released" || x.status === "overridden") && p.used === 0,
    ).reduce((a, x) => a + x.total, 0);
    const used = p.used + usedExtra;
    const rem = p.approved - used - pend;
    const scale = Math.max(p.approved, used + pend);
    const pct = (v: number) => ((v / scale) * 100).toFixed(2) + "%";
    const over = rem < 0;
    return {
      id: p.id,
      desc: p.desc,
      over,
      remAbs: fmt(Math.abs(rem)),
      approvedFmt: p.cur + " " + fmt(p.approved),
      usedFmt: fmt(used),
      pendFmt: fmt(pend),
      remFmt: (over ? "Over by " : "") + fmt(Math.abs(rem)),
      usedW: pct(Math.min(used, p.approved)),
      pendW: pct(Math.max(0, Math.min(pend, p.approved - used))),
      overW: pct(Math.max(0, -rem)),
      stateLabel: over ? "Over approved amount" : rem === 0 ? "Fully used" : "Open",
      stateTone: over ? "red" : rem === 0 ? "grey" : "green",
      aria:
        p.id +
        ": approved " +
        fmt(p.approved) +
        ", used " +
        fmt(used) +
        ", open invoices " +
        fmt(pend) +
        ", " +
        (over ? "over by " + fmt(-rem) : "remaining " + fmt(rem)),
    };
  });
}

interface Props {
  S: VState;
  set: SetV;
  e: Enriched;
  reqOpen: boolean;
}

export function VendorRecordPanel({ S, set, e, reqOpen }: Props) {
  const m = e.m as VendorRecord;
  const isLemaire = m.vid === "V-0377";
  const fx = !!m.eur;
  const spendTotal = m.spend.reduce((a, b) => a + b, 0);
  const openInv = e.mine.filter((x) => x.status === "open" || x.status === "blocked");
  const pos = poViews(m);
  const poRemaining = pos.length
    ? pos[0].over
      ? "Over by " + m.pos[0].cur + " " + pos[0].remAbs
      : m.pos[0].cur + " " + pos[0].remAbs
    : "No PO";

  const invs = e.mine
    .map((x) => ({
      href: routes.invoice(x.id),
      number: x.number,
      iso: x.date,
      cur: x.cur as string,
      total: x.total,
      decision: x.decision,
      status: STATUS_OF[x.status] + (x.failed && x.decision === "not_pay" ? " · " + RISK[x.failed as CheckKey] : ""),
    }))
    .concat(
      m.past.map((p) => ({
        href: routes.invoice("inv-001"),
        number: p[0],
        iso: p[1],
        cur: fx ? "EUR" : "CHF",
        total: p[2],
        decision: "pay" as Decision,
        status: p[3] || "Paid",
      })),
    );

  const tabDefs: [Tab, string, string | null][] = [
    ["overview", "Overview", null],
    ["bank", "Bank details", isLemaire && reqOpen ? "1" : null],
    ["pos", "POs", String(m.pos.length)],
    ["invoices", "Invoices", String(invs.length)],
  ];

  const details: [string, string, boolean?, boolean?][] = [
    ["Legal name", m.name],
    ["UID / VAT", m.uid, true],
    ["Address", m.address + ", " + m.cc],
    ["Phone", m.phone, false, true],
    ["Email", m.email],
    ["Payment terms", m.terms],
    ["Vendor ID", m.vid, true],
  ];

  const glance = [
    { k: "Spend 2026", v: "CHF " + fmt(spendTotal) },
    { k: "Open invoices", v: String(openInv.length) },
    { k: "PO remaining", v: poRemaining },
  ];

  const goBank = () => set({ tab: "bank" });

  return (
    <div className={`rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white ${FADE}`}>
      <div className="px-6 pt-6">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h2 className="m-0 text-[22px] leading-[1.25] font-medium text-ink">{m.name}</h2>
              <span className="mono rounded-[8px] border border-line-strong px-2 py-[2px] text-[12px] text-body">{m.vid}</span>
              <Pill tone="green" icon={<IconOk />}>
                Active
              </Pill>
            </div>
            <p className="mt-1 mb-0 text-muted">
              {m.category} · {m.cc === "IE" ? "Ireland" : "Switzerland"} · vendor since {m.since}
            </p>
          </div>
          <dl className="m-0 flex flex-wrap gap-0">
            {glance.map((g) => (
              <div key={g.k} className="ml-5 min-w-0 border-l border-[rgba(23,23,23,0.10)] pl-5">
                <dt className="text-[13px] text-muted">{g.k}</dt>
                <dd className="num m-0 text-[18px] font-medium whitespace-nowrap text-ink">{g.v}</dd>
              </div>
            ))}
          </dl>
        </div>

        {isLemaire && reqOpen && (
          <div role="alert" className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2.5 border border-review-line bg-review-bg px-4 py-3">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#9a3412" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="flex-none">
              <path d="M12 3l10 18H2z" />
              <path d="M12 10v4M12 17.5v.5" />
            </svg>
            <p className="m-0 flex-[1_1_320px] text-body">
              <span className="font-medium text-ink">IBAN change request pending, not verified.</span> Received by email
              on 2 Dec. Invoice F-7781 (CHF 12&apos;400.00) already uses the new IBAN and is blocked until this is
              resolved.
            </p>
            <button type="button" onClick={goBank} className={`min-h-9 px-4 text-[13px] ${BTN_GHOST}`}>
              Review request
            </button>
          </div>
        )}

        <div role="tablist" aria-label="Vendor record sections" className="mt-5 flex gap-1 overflow-x-auto border-b border-[rgba(23,23,23,0.10)]">
          {tabDefs.map(([id, label, count]) => {
            const on = S.tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => set({ tab: id })}
                className={`-mb-px min-h-11 border-0 bg-transparent px-3.5 text-[14px] whitespace-nowrap hover:text-ink! ${
                  on ? "border-b-2 border-solid border-ink font-medium text-ink" : "border-b-2 border-solid border-transparent text-muted"
                }`}
              >
                {label}
                {count && (
                  <span
                    className={`num ml-1.5 rounded-[8px] px-[7px] text-[12px] ${
                      id === "bank" ? "bg-review-bg text-review" : "bg-hover text-body"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div role="tabpanel" className="p-6">
        {S.tab === "overview" && (
          <div className="flex flex-wrap gap-8">
            <div className="min-w-0 flex-[1_1_340px]">
              <h3 className={`${H3} mb-3`}>Master record</h3>
              <dl className="m-0 grid grid-cols-[minmax(120px,auto)_minmax(0,1fr)] gap-x-4 gap-y-2.5">
                {details.map(([k, v, mono, num]) => (
                  <div key={k} className="contents">
                    <dt className="text-[14px] text-muted">{k}</dt>
                    <dd className={`m-0 text-ink wrap-anywhere ${mono ? "mono text-[13px]" : "text-[14px]"} ${num ? "num" : ""}`}>{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-5 rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-page p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className={H3}>IBAN on file</h3>
                  <button
                    type="button"
                    onClick={goBank}
                    className="lnk min-h-9 border-0 bg-transparent p-0 text-[13px] font-medium text-ink hover:underline"
                  >
                    Bank details
                  </button>
                </div>
                <p className="mono mt-[2px] mb-0 text-[15px] text-ink wrap-anywhere">{m.iban}</p>
                <p className="mt-[2px] mb-0 text-[13px] text-muted">
                  {m.bank} · last verified {m.verified}
                </p>
              </div>
            </div>
            <div className="min-w-0 flex-[1_1_300px]">
              <h3 className={`${H3} mb-3`}>Spend in 2026</h3>
              <table className="num w-full border-collapse text-[14px]">
                <caption className="pb-2 text-left text-[13px] text-muted">
                  Paid and released, in CHF{fx ? " (EUR at 0.94)" : ""}
                </caption>
                <thead>
                  <tr className="border-b border-[rgba(23,23,23,0.10)]">
                    <th scope="col" className="py-2 text-left text-[13px] font-medium text-body">Quarter</th>
                    <th scope="col" className="py-2 text-right text-[13px] font-medium text-body">Invoices</th>
                    <th scope="col" className="py-2 text-right text-[13px] font-medium text-body">CHF</th>
                  </tr>
                </thead>
                <tbody>
                  {m.spend.map((v, i) => (
                    <tr key={i} className="h-9 border-b border-[rgba(23,23,23,0.06)]">
                      <th scope="row" className="text-left font-normal text-body">
                        {"Q" + (i + 1) + (i === 3 ? " (to 4 Dec)" : "")}
                      </th>
                      <td className="text-right text-muted">{m.n2026[i]}</td>
                      <td className="text-right text-ink">{fmt(v)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="h-10">
                    <th scope="row" className="text-left font-medium text-ink">Total 2026</th>
                    <td className="text-right font-medium text-body">{m.n2026.reduce((a, b) => a + b, 0)}</td>
                    <td className="text-right font-semibold text-ink">{fmt(spendTotal)}</td>
                  </tr>
                </tfoot>
              </table>
              <p className="mt-3 mb-0 text-[13px] text-muted">
                {fx
                  ? "Invoiced in EUR; shown in CHF at 0.94 for comparison across vendors."
                  : "Invoices still open or blocked are not counted."}
              </p>
            </div>
          </div>
        )}

        {S.tab === "bank" && <BankTab S={S} set={set} m={m} isLemaire={isLemaire} reqOpen={reqOpen} />}

        {S.tab === "pos" && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-body">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2 w-[14px] bg-ink" />
                Used (paid or released)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2 w-[14px] bg-[#a3a3a3]" />
                Open invoices
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2 w-[14px] bg-stop" />
                Over the approved amount
              </span>
            </div>
            {pos.length === 0 && (
              <p className="m-0 rounded-[8px] border border-[rgba(23,23,23,0.10)] p-5 text-body">
                {m.noPoNote || "No open purchase orders."}
              </p>
            )}
            {pos.map((p) => (
              <div key={p.id} className="rounded-[8px] border border-[rgba(23,23,23,0.10)] px-5 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0">
                    <span className="mono text-[13px] text-ink">{p.id}</span>
                    <span className="text-body"> · {p.desc}</span>
                  </div>
                  <Pill tone={p.stateTone}>{p.stateLabel}</Pill>
                </div>
                <div role="img" aria-label={p.aria} className="mt-3 flex h-2.5 overflow-hidden bg-hover">
                  <span className="block h-full bg-ink" style={{ width: p.usedW }} />
                  <span className="block h-full bg-[#a3a3a3]" style={{ width: p.pendW }} />
                  <span className="block h-full bg-stop" style={{ width: p.overW }} />
                </div>
                <dl className="num mt-2.5 mb-0 grid grid-cols-4 gap-2 text-[13px]">
                  <div>
                    <dt className="text-muted">Approved</dt>
                    <dd className="m-0 font-medium text-ink">{p.approvedFmt}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Used</dt>
                    <dd className="m-0 text-ink">{p.usedFmt}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Open invoices</dt>
                    <dd className="m-0 text-ink">{p.pendFmt}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Remaining</dt>
                    <dd className={`m-0 font-medium ${p.over ? "text-stop" : "text-ink"}`}>{p.remFmt}</dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        )}

        {S.tab === "invoices" && (
          <div className="overflow-x-auto rounded-[8px] border border-[rgba(23,23,23,0.10)]">
            <table className="w-full min-w-[640px] border-collapse text-[14px]">
              <thead>
                <tr className="h-9 bg-hover">
                  <th scope="col" className="px-3 text-left text-[13px] font-medium text-body">Invoice</th>
                  <th scope="col" className="px-3 text-left text-[13px] font-medium text-body">Date</th>
                  <th scope="col" className="px-3 text-right text-[13px] font-medium text-body">Amount</th>
                  <th scope="col" className="px-3 text-left text-[13px] font-medium text-body">Decision</th>
                  <th scope="col" className="px-3 text-left text-[13px] font-medium text-body">Status</th>
                  <th scope="col" className="px-3">
                    <span className="absolute h-px w-px overflow-hidden [clip:rect(0_0_0_0)]">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {invs.map((r, i) => {
                  const [label, tone] = DECISION[r.decision];
                  return (
                    <tr key={i} className="h-11 border-t border-[rgba(23,23,23,0.08)] hover:bg-page!">
                      <td className="px-3">
                        <Link href={r.href} className="lnk mono text-[13px] text-ink">
                          {r.number}
                        </Link>
                      </td>
                      <td className="num px-3 text-body">{dd(r.iso)}</td>
                      <td className="num px-3 text-right whitespace-nowrap text-ink">
                        <span className="text-muted">{r.cur}</span> {fmt(r.total)}
                      </td>
                      <td className="px-3">
                        <Pill
                          tone={tone}
                          icon={r.decision === "pay" ? <IconOk /> : r.decision === "review" ? <IconExcl /> : <IconNo />}
                        >
                          {label}
                        </Pill>
                      </td>
                      <td className="px-3 text-body">{r.status}</td>
                      <td className="px-3 text-right">
                        <Link
                          href={r.href}
                          aria-label={"Open invoice " + r.number}
                          className="lnk text-[13px] font-medium whitespace-nowrap text-ink"
                        >
                          Open
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
