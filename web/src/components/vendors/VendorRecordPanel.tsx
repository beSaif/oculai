import { useState } from "react";
import type { DocView } from "@/lib/dataset";
import type { DatasetState } from "@/lib/dataset-store";
import { dmy, fmt } from "@/lib/format";
import { groupIban, paidOf, plainReason, type VendorEntry } from "./model";
import { DocTable, FADE, H3, IconNo, IconOk, IconWarn, Pill, TH } from "./ui";

type Tab = "invoices" | "paid";

interface Props {
  e: VendorEntry;
  docs: readonly DocView[];
  S: DatasetState;
  setLabel: string;
}

export function VendorRecordPanel({ e, docs, S, setLabel }: Props) {
  const { v, bl } = e;
  const paid = paidOf(v);
  const [tab, setTab] = useState<Tab>(docs.length || !paid.length ? "invoices" : "paid");
  const ibanDiffs = v.iban ? docs.filter((d) => d.flat.iban && d.flat.iban !== v.iban).length : 0;

  const glance = [
    { k: `Invoices in ${setLabel.toLowerCase()}`, val: String(docs.length) },
    { k: "Past payments", val: String(paid.length) },
    { k: "Last paid", val: paid.length ? dmy(paid[0].paid_on) : "—" },
  ];

  const tabDefs: [Tab, string, number][] = [
    ["invoices", "Invoices", docs.length],
    ["paid", "Past payments", paid.length],
  ];

  return (
    <div className={`rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white ${FADE}`}>
      <div className="px-6 pt-6">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h2 className={`m-0 text-[22px] leading-[1.25] font-medium ${v.name ? "text-ink" : "text-muted"}`}>{e.name}</h2>
              <span className="mono rounded-[8px] border border-line-strong px-2 py-[2px] text-[12px] text-body">{e.id}</span>
              {bl ? (
                <Pill tone="red" icon={<IconNo />}>
                  Blacklisted
                </Pill>
              ) : (
                <Pill tone="green" icon={<IconOk />}>
                  Not blacklisted
                </Pill>
              )}
            </div>
            <p className="mt-1 mb-0 text-muted">In the company database, matched to invoices by UID.</p>
          </div>
          <dl className="m-0 flex flex-wrap gap-0">
            {glance.map((g) => (
              <div key={g.k} className="ml-5 min-w-0 border-l border-[rgba(23,23,23,0.10)] pl-5">
                <dt className="text-[13px] text-muted">{g.k}</dt>
                <dd className="num m-0 text-[18px] font-medium whitespace-nowrap text-ink">{g.val}</dd>
              </div>
            ))}
          </dl>
        </div>

        {bl && (
          <div role="alert" className="mt-4 flex items-start gap-3 border border-stop-line bg-stop-bg px-4 py-3">
            <span className="mt-[3px] flex-none text-stop">
              <IconWarn />
            </span>
            <p className="m-0 text-body">
              <span className="font-medium text-ink">On the blacklist: {plainReason(bl.reason)}.</span> Listed as {bl.name}
              {bl.uid === v.uid ? `, UID ${bl.uid}` : ""}
              {v.iban && bl.iban === v.iban ? `, IBAN ${groupIban(bl.iban)}` : ""}. Invoices from this vendor are not paid.
            </p>
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-4">
          <dl className="m-0 grid min-w-0 flex-[1_1_260px] grid-cols-[minmax(100px,auto)_minmax(0,1fr)] content-start gap-x-4 gap-y-2.5">
            <dt className="text-[14px] text-muted">Name</dt>
            <dd className="m-0 text-[14px] text-ink">{v.name ?? <span className="text-muted">Not on file</span>}</dd>
            <dt className="text-[14px] text-muted">UID</dt>
            <dd className="mono m-0 text-[13px] text-ink">{v.uid}</dd>
            <dt className="text-[14px] text-muted">Vendor ID</dt>
            <dd className="mono m-0 text-[13px] text-ink">{e.id}</dd>
          </dl>
          <div className="min-w-0 flex-[1_1_300px] rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-page p-4">
            <h3 className={H3}>IBAN on file</h3>
            {v.iban ? (
              <p className="mono mt-[2px] mb-0 text-[15px] text-ink wrap-anywhere">{groupIban(v.iban)}</p>
            ) : (
              <p className="mt-[2px] mb-0 text-[14px] text-muted">None. Invoices can&apos;t be compared with a known IBAN.</p>
            )}
            {ibanDiffs > 0 && (
              <p className="mt-1.5 mb-0 text-[13px] text-stop">
                {ibanDiffs === 1 ? "1 invoice asks" : `${ibanDiffs} invoices ask`} for payment to a different IBAN.
              </p>
            )}
          </div>
        </div>

        <div role="tablist" aria-label="Vendor record sections" className="mt-5 flex gap-1 overflow-x-auto border-b border-[rgba(23,23,23,0.10)]">
          {tabDefs.map(([id, label, count]) => {
            const on = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setTab(id)}
                className={`-mb-px min-h-11 border-0 bg-transparent px-3.5 text-[14px] whitespace-nowrap hover:text-ink! ${
                  on ? "border-b-2 border-solid border-ink font-medium text-ink" : "border-b-2 border-solid border-transparent text-muted"
                }`}
              >
                {label}
                <span className="num ml-1.5 rounded-[8px] bg-hover px-[7px] text-[12px] text-body">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div role="tabpanel" className="p-6">
        {tab === "invoices" &&
          (docs.length ? (
            <DocTable docs={docs} S={S} ibanOnFile={v.iban} />
          ) : (
            <p className="m-0 rounded-[8px] border border-[rgba(23,23,23,0.10)] p-5 text-body">
              No invoices from this vendor in the {setLabel.toLowerCase()}.
            </p>
          ))}

        {tab === "paid" &&
          (paid.length ? (
            <div className="overflow-x-auto rounded-[8px] border border-[rgba(23,23,23,0.10)]">
              <table className="num w-full min-w-[520px] border-collapse text-[14px]">
                <thead>
                  <tr className="h-9 bg-hover">
                    <th scope="col" className={TH}>Invoice</th>
                    <th scope="col" className={TH}>Issued</th>
                    <th scope="col" className={TH}>Paid on</th>
                    <th scope="col" className={`${TH} text-right!`}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {paid.map((p) => (
                    <tr key={`${p.invoice_number}|${p.paid_on}`} className="h-10 border-t border-[rgba(23,23,23,0.08)]">
                      <td className="mono px-3 text-[13px] text-ink">{p.invoice_number}</td>
                      <td className="px-3 text-body">{dmy(p.issued_on)}</td>
                      <td className="px-3 text-body">{dmy(p.paid_on)}</td>
                      <td className="px-3 text-right whitespace-nowrap text-ink">
                        <span className="text-muted">{p.currency}</span> {fmt(p.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="m-0 rounded-[8px] border border-[rgba(23,23,23,0.10)] p-5 text-body">
              No past payments to this vendor in the company database.
            </p>
          ))}
      </div>
    </div>
  );
}
