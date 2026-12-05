import Link from "next/link";
import type { ReactNode } from "react";
import { reasonMsg, say, showField, type DocView } from "@/lib/dataset";
import { statusOf, type DatasetState } from "@/lib/dataset-store";
import { fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import { useT } from "@/lib/i18n";

export type Tone = "green" | "amber" | "red" | "grey";

const TONE: Record<Tone, string> = {
  green: "bg-pay-bg text-pay",
  amber: "bg-review-bg text-review",
  red: "bg-stop-bg text-stop",
  grey: "bg-hover text-body",
};

/** Small status pill with an optional 12px icon. */
export function Pill({ tone, icon, children }: { tone: Tone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-[5px] rounded-[8px] py-[2px] pr-[10px] pl-[8px] text-[12px] font-medium whitespace-nowrap ${TONE[tone]}`}
    >
      {icon}
      {children}
    </span>
  );
}

const small = (children: ReactNode) => (
  <svg
    aria-hidden="true"
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.25"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);

export const IconWarn = () =>
  small(
    <>
      <path d="M12 3l10 18H2z" />
      <path d="M12 10v4M12 17.5v.5" />
    </>,
  );
export const IconOk = () =>
  small(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l2.5 2.5L16 9.5" />
    </>,
  );
export const IconNo = () =>
  small(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M6 18L18 6" />
    </>,
  );

/** Button look from the design (.b-ghost). */
export const BTN_GHOST =
  "rounded-[8px] border border-line-strong bg-white font-medium text-body hover:border-muted hover:bg-hover";

/** `fade` animation from the design. */
export const FADE = "motion-safe:animate-[vfade_150ms_cubic-bezier(0.22,1,0.36,1)]";
export const FADE_KEYFRAMES =
  "@keyframes vfade{from{opacity:0;transform:translateY(2px)}to{opacity:1;transform:none}}";

export const H3 = "m-0 text-[15px] font-medium text-ink";

export const TH = "px-3 text-left text-[13px] font-medium text-body";

export const STATUS = { open: "Open", released: "Released", blocked: "Blocked" } as const;

/**
 * The current data set's invoices, each linking to its page. With `ibanOnFile`, an invoice
 * whose IBAN differs from it is flagged.
 */
export function DocTable({ docs, S, ibanOnFile }: { docs: readonly DocView[]; S: DatasetState; ibanOnFile?: string | null }) {
  const t = useT();
  return (
    <div className="overflow-x-auto rounded-[8px] border border-[rgba(23,23,23,0.10)]">
      <table className="w-full min-w-[640px] border-collapse text-[14px]">
        <thead>
          <tr className="h-9 bg-hover">
            <th scope="col" className={TH}>{t("Invoice")}</th>
            <th scope="col" className={TH}>{t("Date")}</th>
            <th scope="col" className={`${TH} text-right!`}>{t("Total")}</th>
            <th scope="col" className={TH}>{t("Decision")}</th>
            <th scope="col" className={TH}>{t("Status")}</th>
          </tr>
        </thead>
        <tbody>
          {docs.map((d) => {
            const f = d.flat;
            const pay = d.decision === "pay";
            const ibanDiff = !!ibanOnFile && !!f.iban && f.iban !== ibanOnFile;
            const status = statusOf(S, d.rec.id);
            return (
              <tr key={d.rec.id} className="border-t border-[rgba(23,23,23,0.08)] align-top hover:bg-page!">
                <td className="px-3 py-2.5">
                  <Link href={routes.invoice(d.rec.id)} className="lnk mono text-[13px] text-ink">
                    {f.number ?? t("No number")}
                  </Link>
                  {ibanDiff && (
                    <span className="mt-1 block">
                      <Pill tone="red" icon={<IconWarn />}>
                        {t("IBAN differs: {iban}", { iban: showField("iban", f.iban) })}
                      </Pill>
                    </span>
                  )}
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
                <td className="px-3 py-2.5">
                  <Pill tone={pay ? "green" : "red"} icon={pay ? <IconOk /> : <IconNo />}>
                    {pay ? t("Pay") : t("Don’t pay")}
                  </Pill>
                  {!pay && <span className="mt-1 block text-[13px] text-muted">{say(reasonMsg(d), t)}</span>}
                </td>
                <td className="px-3 py-2.5 text-body">{t(STATUS[status])}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
