import { useState } from "react";
import type { DataSource, DocView } from "@/lib/dataset";
import type { DatasetState } from "@/lib/dataset-store";
import { dmy, fmt } from "@/lib/format";
import { groupIban, paidOf, plainReason, type VendorEntry } from "./model";
import { DocTable, FADE, IconNo, IconWarn, Pill, TH } from "./ui";
import { useT } from "@/lib/i18n";

type Tab = "invoices" | "paid";

interface Props {
  e: VendorEntry;
  docs: readonly DocView[];
  S: DatasetState;
  source: DataSource;
}

/** A red line under the facts: the one thing on this record a reviewer must not miss. */
function Alert({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-[8px] border border-stop-line bg-stop-bg px-4 py-2.5 text-[14px] text-body">
      <span className="mt-[3px] flex-none text-stop">
        <IconWarn />
      </span>
      <p className="m-0">{children}</p>
    </div>
  );
}

export function VendorRecordPanel({ e, docs, S, source }: Props) {
  const t = useT();
  const { v, bl } = e;
  const paid = paidOf(v);
  const [tab, setTab] = useState<Tab>(docs.length || !paid.length ? "invoices" : "paid");
  const ibanDiffs = v.iban ? docs.filter((d) => d.flat.iban && d.flat.iban !== v.iban).length : 0;

  const facts: { k: string; val: React.ReactNode; mono?: boolean; wide?: boolean }[] = [
    { k: "UID", val: v.uid, mono: true },
    { k: t("IBAN on file"), val: v.iban ? groupIban(v.iban) : <span className="font-sans text-muted">{t("None|IBAN")}</span>, mono: true, wide: true },
    { k: t("Last paid"), val: paid.length ? dmy(paid[0].paid_on) : <span className="text-muted">{t("Never")}</span> },
  ];

  const tabDefs: [Tab, string, number][] = [
    ["invoices", source === "test" ? t("Invoices in the test set") : t("Invoices in the train set"), docs.length],
    ["paid", t("Past payments"), paid.length],
  ];

  return (
    <div className={`rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white ${FADE}`}>
      <div className="px-6 pt-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className={`m-0 text-[22px] leading-[1.25] font-medium ${v.name ? "text-ink" : "text-muted"}`}>{v.name ? e.name : t(e.name)}</h2>
          <span className="mono text-[13px] text-muted">{e.id}</span>
          {bl && (
            <Pill tone="red" icon={<IconNo />}>
              {t("Blacklisted")}
            </Pill>
          )}
        </div>

        <dl className="mt-4 mb-0 flex flex-wrap gap-x-10 gap-y-3">
          {facts.map((f) => (
            <div key={f.k} className="min-w-0">
              <dt className="text-[12px] text-muted">{f.k}</dt>
              <dd className={`m-0 text-[15px] text-ink ${f.mono ? "mono text-[14px]" : "num"} ${f.wide ? "wrap-anywhere" : "whitespace-nowrap"}`}>{f.val}</dd>
            </div>
          ))}
        </dl>

        {bl && (
          <Alert>
            <span className="font-medium text-ink">{t("On the blacklist: {reason}.", { reason: t(plainReason(bl.reason)) })}</span>{" "}
            {t("Invoices from this vendor are not paid.")}
          </Alert>
        )}
        {!bl && ibanDiffs > 0 && (
          <Alert>
            <span className="font-medium text-ink">
              {ibanDiffs === 1
                ? t("1 invoice asks for payment to a different IBAN")
                : t("{n} invoices ask for payment to a different IBAN", { n: ibanDiffs })}
            </span>{" "}
            {t("than the one on file.")}
          </Alert>
        )}

        <div role="tablist" aria-label={t("Vendor record sections")} className="mt-5 flex gap-1 overflow-x-auto border-b border-[rgba(23,23,23,0.10)]">
          {tabDefs.map(([id, label, count]) => {
            const on = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setTab(id)}
                className={`-mb-px min-h-11 border-0 bg-transparent px-3 text-[14px] whitespace-nowrap hover:text-ink! ${
                  on ? "border-b-2 border-solid border-ink font-medium text-ink" : "border-b-2 border-solid border-transparent text-muted"
                }`}
              >
                {label}
                <span className="num ml-1.5 text-[13px] text-muted">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div role="tabpanel" className="p-6 pt-4">
        {tab === "invoices" &&
          (docs.length ? (
            <DocTable docs={docs} S={S} ibanOnFile={v.iban} />
          ) : (
            <p className="m-0 py-6 text-center text-muted">
              {source === "test" ? t("No invoices from this vendor in the test set.") : t("No invoices from this vendor in the train set.")}
            </p>
          ))}

        {tab === "paid" &&
          (paid.length ? (
            <div className="overflow-x-auto rounded-[8px] border border-[rgba(23,23,23,0.10)]">
              <table className="num w-full min-w-[480px] border-collapse text-[14px]">
                <thead>
                  <tr className="h-9 bg-hover">
                    <th scope="col" className={TH}>{t("Invoice")}</th>
                    <th scope="col" className={TH}>{t("Issued")}</th>
                    <th scope="col" className={TH}>{t("Paid on")}</th>
                    <th scope="col" className={`${TH} text-right!`}>{t("Total")}</th>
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
            <p className="m-0 py-6 text-center text-muted">{t("No past payments to this vendor in the company database.")}</p>
          ))}
      </div>
    </div>
  );
}
