import Link from "next/link";
import { IBAN_FILE, IBAN_INV, type ApprovalItem } from "@/data/approve";
import { fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import motion from "./motion.module.css";
import { BackButton, BTN_BLUE, BTN_GHOST, BTN_RED, CARD, HDR, Icon, IconBlocked } from "./parts";

const DT = "text-muted";
const DD = "m-0 text-ink";

function IbanEvidence() {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="m-0 text-[13px] text-muted">IBAN on file (since 14 Mar 2023)</p>
        <p className="mono m-0 mt-0.5 flex flex-wrap gap-x-1.5 text-sm text-ink">
          {IBAN_FILE.map((g, i) => (
            <span key={i}>{g}</span>
          ))}
        </p>
      </div>
      <div>
        <p className="m-0 text-[13px] text-muted">IBAN on the invoice</p>
        <p className="mono m-0 mt-0.5 flex flex-wrap gap-x-1.5 text-sm text-ink">
          {IBAN_INV.map((g, i) => (
            <span
              key={i}
              className={g !== IBAN_FILE[i] ? "text-stop underline decoration-stop underline-offset-[3px]" : "text-ink"}
            >
              {g}
            </span>
          ))}
        </p>
        <p className="m-0 mt-1.5 text-[13px] text-stop">5 of 6 groups differ: a different bank, not a typo.</p>
      </div>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 border-t border-line pt-2.5 text-sm">
        <dt className={DT}>Change asked by</dt>
        <dd className={DD}>
          Email, 2 Dec, from <span className="mono text-[13px] [overflow-wrap:anywhere]">bureau-lemaire-sa.ch</span> (on file:
          bureau-lemaire.ch)
        </dd>
        <dt className={DT}>Call-back</dt>
        <dd className={DD}>Not done yet</dd>
        <dt className={DT}>Due</dt>
        <dd className={DD}>5 Dec, tomorrow (usual terms: 30 days)</dd>
      </dl>
    </div>
  );
}

function TotalsEvidence() {
  const TH = "text-left font-normal text-body";
  const TD = "text-right text-ink";
  return (
    <div>
      <table className="num w-full border-collapse text-sm">
        <tbody>
          <tr className="h-8">
            <th scope="row" className={TH}>Room hire</th>
            <td className={TD}>1&apos;980.00</td>
          </tr>
          <tr className="h-8">
            <th scope="row" className={TH}>Catering, 38 guests</th>
            <td className={TD}>906.95</td>
          </tr>
          <tr className="h-8">
            <th scope="row" className={TH}>VAT 3.8% / 8.1%</th>
            <td className={TD}>233.80</td>
          </tr>
          <tr className="h-9 border-t border-[rgba(23,23,23,0.10)]">
            <th scope="row" className="text-left font-medium text-ink">Sum of lines</th>
            <td className="text-right font-medium text-ink">3&apos;120.75</td>
          </tr>
          <tr className="h-9">
            <th scope="row" className="text-left font-medium text-ink">Total on invoice</th>
            <td className="text-right font-medium text-ink">
              <span className="inline-block rounded-[12px_9px_14px_10px] border-[1.5px] border-stop px-1.5">3&apos;120.80</span>
            </td>
          </tr>
        </tbody>
      </table>
      <p className="m-0 mt-2 text-[13px] text-stop">Difference CHF 0.05: the total is rounded to 5 Rappen.</p>
      <p className="m-0 mt-1.5 text-[13px] text-muted">
        All other checks pass: known vendor since 2017, IBAN matches, not paid before, within PO-88099.
      </p>
    </div>
  );
}

function VendorEvidence() {
  return (
    <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
      <dt className={DT}>Vendor master</dt>
      <dd className="m-0 text-stop">No match in 1&apos;248 vendors</dd>
      <dt className={DT}>Closest name</dt>
      <dd className={DD}>DataFlow AG (V-0815), 41% similar</dd>
      <dt className={DT}>Purchase order</dt>
      <dd className="m-0 text-stop">None quoted</dd>
      <dt className={DT}>IBAN</dt>
      <dd className="mono m-0 text-[13px] [overflow-wrap:anywhere] text-ink">DE89 3704 0044 0532 0130 00</dd>
      <dt className={DT}>Terms</dt>
      <dd className={DD}>7 days, due 9 Dec</dd>
      <dt className={DT}>Amount</dt>
      <dd className="num m-0 text-ink">EUR 18&apos;900.00, about CHF 17&apos;766.00</dd>
    </dl>
  );
}

type Props = {
  x: ApprovalItem;
  pos: string;
  /** Lea asked Saif and the item is still open. */
  askedNote: string | null;
  canAct: boolean;
  onBack: () => void;
  onPrimary: () => void;
  onSecond: () => void;
  onAsk: () => void;
};

/** One blocked item or override request, with its evidence and the decision bar. */
export function ApprovalDetail({ x, pos, askedNote, canAct, onBack, onPrimary, onSecond, onAsk }: Props) {
  const isOverride = x.kind === "override";
  return (
    <>
      <header className={`${HDR} px-2 pt-1 pb-4`}>
        <div className="flex h-12 items-center justify-between">
          <BackButton onClick={onBack} />
          <span className="num pr-2 text-sm text-muted">{pos}</span>
        </div>
        <div className="px-2 pt-1">
          <h1 className="m-0 text-[22px] leading-[1.25] font-medium">{x.vendor}</h1>
          <p className="num m-0 mt-0.5 text-sm text-muted">
            Invoice {x.number} · due {x.due} ({x.dueNote.replace("due ", "")})
          </p>
          <p className="num m-0 mt-2.5 text-[28px] leading-[1.2] font-medium">
            <span className="text-base font-normal text-muted">{x.cur}</span> {fmt(x.total)}
          </p>
        </div>
      </header>

      <div className={`${motion.fade} flex min-h-0 flex-auto flex-col gap-3 overflow-y-auto px-4 pt-4 pb-6`}>
        <section aria-label="Verdict" className={CARD}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-[5px] rounded-lg bg-stop-bg py-[3px] pr-3 pl-[9px] text-[13px] font-medium text-stop">
              <IconBlocked size={14} />
              Don&apos;t pay
            </span>
            <span className="text-sm text-body">{x.verdictNote}</span>
          </div>
          <p className="m-0 mt-2.5 text-ink">{x.reason}</p>
        </section>

        <section aria-labelledby="ev-h" className={CARD}>
          <h2 id="ev-h" className="m-0 mb-2.5 text-base font-medium text-ink">
            Evidence
          </h2>
          {x.evidence === "iban" && <IbanEvidence />}
          {x.evidence === "totals" && <TotalsEvidence />}
          {x.evidence === "vendor" && <VendorEvidence />}
          <Link
            href={routes.invoice(x.id)}
            className="mt-1.5 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink no-underline"
          >
            Open the full invoice
            <Icon size={16} strokeWidth={1.5}>
              <path d="M5 12h14M13 6l6 6-6 6" />
            </Icon>
          </Link>
        </section>

        <section aria-labelledby="note-h" className={CARD}>
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-flex size-8 flex-none items-center justify-center rounded-lg bg-hover text-xs font-medium text-ink"
            >
              SK
            </span>
            <div className="min-w-0">
              <h2 id="note-h" className="m-0 text-sm font-medium text-ink">
                Note from Saif K., AP clerk
              </h2>
              <p className="num m-0 text-[13px] text-muted">Today at {x.sent}</p>
            </div>
          </div>
          <p className="m-0 mt-2.5 text-ink">{x.note}</p>
        </section>

        {askedNote !== null && (
          <p role="status" className="m-0 bg-hover px-4 py-3 text-sm text-body">
            You asked Saif: &quot;{askedNote}&quot;. You can still decide now.
          </p>
        )}
      </div>

      {canAct && (
        <div className="flex flex-none flex-col gap-2 border-t border-[rgba(23,23,23,0.10)] bg-surface px-4 pt-3 pb-5">
          <button onClick={onPrimary} className={isOverride ? BTN_BLUE : BTN_RED}>
            {isOverride ? "Approve override & pay" : "Approve block"}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={onSecond} className={`${BTN_GHOST} min-h-12 px-3 text-[15px]`}>
              {isOverride ? "Reject override" : "Reject & release"}
            </button>
            <button onClick={onAsk} className={`${BTN_GHOST} min-h-12 px-3 text-[15px]`}>
              Ask Saif
            </button>
          </div>
        </div>
      )}
    </>
  );
}
