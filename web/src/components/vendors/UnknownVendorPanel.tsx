import Link from "next/link";
import { routes } from "@/lib/routes";
import { BTN_DARK, BTN_GHOST, FADE, H3, IconNo, Pill } from "./ui";
import type { SetV } from "./VendorsScreen";

const DT = "text-muted";
const DD = "m-0 text-ink";

function Step({ done, children }: { done?: boolean; children: string }) {
  return (
    <li className="flex items-start gap-2.5">
      {done ? (
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#166534" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-[3px] flex-none">
          <circle cx="12" cy="12" r="9" />
          <path d="M8 12.5l2.5 2.5L16 9.5" />
        </svg>
      ) : (
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-[3px] flex-none">
          <circle cx="12" cy="12" r="9" />
        </svg>
      )}
      <span>{children}</span>
    </li>
  );
}

export function UnknownVendorPanel({ onboarding, set }: { onboarding: boolean; set: SetV }) {
  return (
    <div className={`rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white ${FADE}`}>
      <div className="border-b border-[rgba(23,23,23,0.10)] px-6 pt-6 pb-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="m-0 text-[22px] leading-[1.25] font-medium text-ink">DataForge GmbH</h2>
          <Pill tone="red" icon={<IconNo />}>
            Not in master data
          </Pill>
        </div>
        <p className="mt-1.5 mb-0 text-muted">
          Seen only on invoice DF-0042, received 4 Dec 2026, 09:25. No vendor ID, no PO, no bank details on file.
        </p>
      </div>
      <div className="flex flex-wrap gap-6 p-6">
        <div className="min-w-0 flex-[1_1_300px]">
          <h3 className={`${H3} mb-2.5`}>What the invoice says</h3>
          <dl className="m-0 grid grid-cols-[minmax(120px,auto)_minmax(0,1fr)] gap-x-4 gap-y-2 text-[14px]">
            <dt className={DT}>Legal name</dt>
            <dd className={DD}>DataForge GmbH</dd>
            <dt className={DT}>Address</dt>
            <dd className={DD}>Torstrasse 140, 10119 Berlin, DE</dd>
            <dt className={DT}>VAT ID</dt>
            <dd className={`mono ${DD} text-[13px]`}>DE 318 774 209 (not checked)</dd>
            <dt className={DT}>IBAN</dt>
            <dd className={`mono ${DD} text-[13px] wrap-anywhere`}>DE89 3704 0044 0532 0130 00</dd>
            <dt className={DT}>Amount</dt>
            <dd className={`num ${DD} font-medium`}>EUR 18&apos;900.00</dd>
            <dt className={DT}>Terms</dt>
            <dd className={DD}>7 days (due 9 Dec 2026)</dd>
          </dl>
          <Link
            href={routes.invoice("inv-010")}
            className="lnk mt-4 inline-flex items-center gap-1.5 font-medium text-ink"
          >
            Open invoice DF-0042{" "}
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </Link>
        </div>
        <div className="min-w-0 flex-[1_1_300px] rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-page p-5">
          <h3 className={`${H3} mb-1.5`}>Onboarding</h3>
          {!onboarding ? (
            <div>
              <p className="mt-0 mb-3.5 text-body">
                We don&apos;t pay suppliers we don&apos;t know. Onboarding asks procurement to confirm the business need
                and collects a UID check, a bank letter and a call-back before the vendor gets an ID.
              </p>
              <button type="button" onClick={() => set({ onboarding: true })} className={`min-h-11 px-[22px] text-[14px] ${BTN_DARK}`}>
                Start onboarding
              </button>
            </div>
          ) : (
            <div className={FADE} role="status">
              <p className="mt-0 mb-3 text-body">
                Request ONB-0019 sent to procurement on 4 Dec 2026, 10:42. Invoice DF-0042 stays on hold until all four
                steps are done.
              </p>
              <ol className="m-0 flex list-none flex-col gap-2 p-0">
                <Step done>Request logged and requester asked for the business need</Step>
                <Step>UID / VAT register check (DE)</Step>
                <Step>Bank letter on letterhead, then a call-back on an independently sourced number</Step>
                <Step>PO raised for the work already invoiced</Step>
              </ol>
              <button type="button" onClick={() => set({ onboarding: false })} className={`mt-3.5 min-h-9 px-3.5 text-[13px] ${BTN_GHOST}`}>
                Withdraw request
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
