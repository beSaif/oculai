import Link from "next/link";
import { reasonMsg, say, showField } from "@/lib/dataset";
import { statusOf, type DatasetState } from "@/lib/dataset-store";
import { fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import { useT } from "@/lib/i18n";
import { blacklistOfGroup, NO_NAME_ON_INVOICE, plainReason, type UnknownGroup } from "./model";
import { FADE, STATUS, TH } from "./ui";

/** Invoices whose UID is missing or not in the company database, in one table grouped by the name on the invoice. */
export function UnknownVendorPanel({ groups, S }: { groups: readonly UnknownGroup[]; S: DatasetState }) {
  const t = useT();
  return (
    <div className={`rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white ${FADE}`}>
      <div className="px-6 pt-5 pb-4">
        <h2 className="m-0 text-[22px] leading-[1.25] font-medium text-ink">{t("Unknown vendors")}</h2>
      </div>
      <div className="px-6 pb-6">
        {groups.length === 0 ? (
          <p className="m-0 py-6 text-center text-muted">{t("Every invoice matches a vendor in the company database.")}</p>
        ) : (
          <div className="overflow-x-auto rounded-[8px] border border-[rgba(23,23,23,0.10)]">
            <table className="w-full min-w-[680px] border-collapse text-[14px]">
              <thead>
                <tr className="h-9 bg-hover">
                  <th scope="col" className={TH}>{t("Name on the invoice")}</th>
                  <th scope="col" className={TH}>{t("Invoice")}</th>
                  <th scope="col" className={TH}>{t("Date")}</th>
                  <th scope="col" className={`${TH} text-right!`}>{t("Total")}</th>
                  <th scope="col" className={TH}>{t("Why not paid")}</th>
                  <th scope="col" className={TH}>{t("Status")}</th>
                </tr>
              </thead>
              {groups.map((g) => {
                const bl = blacklistOfGroup(g);
                return (
                  <tbody key={g.name} className="border-t border-[rgba(23,23,23,0.12)]">
                    {g.docs.map((d, i) => {
                      const f = d.flat;
                      return (
                        <tr key={d.rec.id} className="align-top hover:bg-page!">
                          {i === 0 && (
                            <th scope="rowgroup" rowSpan={g.docs.length} className="max-w-[240px] px-3 py-2.5 text-left font-normal">
                              <span className="block font-medium text-ink">{g.name === NO_NAME_ON_INVOICE ? t(g.name) : g.name}</span>
                              {g.uids.length ? (
                                g.uids.map((u) => (
                                  <span key={u} className="mono block text-[12px] whitespace-nowrap text-muted">
                                    {u}
                                  </span>
                                ))
                              ) : (
                                <span className="block text-[12px] text-muted">{t("No UID")}</span>
                              )}
                              {bl && <span className="mt-0.5 block text-[12px] font-medium text-stop">{t("Blacklisted: {reason}", { reason: t(plainReason(bl.reason)) })}</span>}
                            </th>
                          )}
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <Link href={routes.invoice(d.rec.id)} className="lnk mono text-[13px] text-ink">
                              {f.number ?? t("No number")}
                            </Link>
                          </td>
                          <td className="num px-3 py-2.5 whitespace-nowrap text-body">{showField("issued_on", f.issued_on)}</td>
                          <td className="num px-3 py-2.5 text-right whitespace-nowrap text-ink">
                            {f.total == null ? (
                              <span className="text-muted">—</span>
                            ) : (
                              <>
                                <span className="text-muted">{f.currency ?? ""}</span> {fmt(Number(f.total))}
                              </>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-[13px] text-muted">{say(reasonMsg(d), t)}</td>
                          <td className="px-3 py-2.5 text-body">{t(STATUS[statusOf(S, d.rec.id)])}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                );
              })}
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
