import Link from "next/link";
import { AUDIT_ACTORS, AUDIT_TYPE_LABEL, shortHash, type AuditTone, type ChainedEvent } from "@/data/audit";
import { routes } from "@/lib/routes";
import { Chevron, ChevronRight, TypeIcon } from "./icons";
import motion from "./motion.module.css";

const PILL = "inline-flex h-[22px] items-center rounded-lg border px-2 text-xs font-medium";
export const TONE: Record<AuditTone, string> = {
  pay: `${PILL} border-pay-line bg-pay-bg text-pay`,
  review: `${PILL} border-review-line bg-review-bg text-review`,
  not_pay: `${PILL} border-stop-line bg-stop-bg text-stop`,
  neutral: "font-medium text-ink",
  mono: "mono text-xs text-ink",
};
const OUT = { pay: "Pay", review: "Needs review", not_pay: "Don’t pay" } as const;

const ICON_COLOR: Partial<Record<ChainedEvent["type"], string>> = {
  released: "text-pay",
  blocked: "text-stop",
  override: "text-review",
  bank: "text-review",
};

const H3 = "m-0 mb-2 text-[13px] leading-4 font-medium text-ink";
const DL = "m-0 grid grid-cols-[minmax(96px,max-content)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px] leading-5";
const DT = "text-muted";
const DD_MONO = "mono m-0 text-xs";

type Props = { e: ChainedEvent; open: boolean; onToggle: () => void };

/** One entry of the trail, with its expandable Change / Details / Integrity panel. */
export function AuditEventRow({ e, open, onToggle }: Props) {
  const detailId = `d-${e.id}`;
  const details: ReadonlyArray<readonly [string, string, (0 | 1)?]> = [
    ...e.details,
    ["Actor", AUDIT_ACTORS[e.actor]],
    ["Timestamp", `${e.ts}+01:00`, 1],
  ];

  return (
    <li className="border-t border-[rgba(23,23,23,0.06)]">
      <div className="grid min-h-[52px] grid-cols-[80px_176px_minmax(0,1fr)_168px_44px] items-center gap-4 py-1 pr-3 pl-4 transition-colors duration-150 ease-out-soft hover:bg-page motion-reduce:transition-none max-[720px]:grid-cols-[64px_minmax(0,1fr)_40px]">
        <span className="mono num text-[13px] text-body">{e.ts.slice(11, 19)}</span>
        <span className="inline-flex min-w-0 items-center gap-2 text-[13px] text-body max-[720px]:hidden">
          <span
            aria-hidden="true"
            className={`inline-flex size-6 flex-none items-center justify-center rounded-full bg-hover ${ICON_COLOR[e.type] ?? "text-body"}`}
          >
            <TypeIcon type={e.type} />
          </span>
          {AUDIT_TYPE_LABEL[e.type]}
        </span>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="[overflow-wrap:anywhere] text-ink">{e.text}</span>
          {e.outcome && e.type === "decided" && <span className={TONE[e.outcome]}>{OUT[e.outcome]}</span>}
        </div>
        <span className="overflow-hidden text-[13px] text-ellipsis whitespace-nowrap text-muted max-[720px]:hidden">
          {AUDIT_ACTORS[e.actor]}
        </span>
        <button
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={detailId}
          aria-label={`${open ? "Hide details for " : "Show details for "}${e.text}`}
          className="inline-flex size-9 items-center justify-center rounded-lg border-0 bg-transparent text-body hover:bg-hover"
        >
          <Chevron
            className="transition-transform duration-150 ease-out-soft motion-reduce:transition-none"
            style={{ transform: `rotate(${open ? "180deg" : "0deg"})` }}
          />
        </button>
      </div>

      {open && (
        <div
          id={detailId}
          className={`${motion.rise} mx-4 mb-4 grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-x-8 gap-y-4 rounded-lg border border-line bg-page p-4`}
        >
          {e.before && (
            <div>
              <h3 className={H3}>Change</h3>
              <dl className="m-0 grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px] leading-5">
                <dt className={DT}>Before</dt>
                <dd className="m-0">
                  <span className={TONE[e.beforeTone ?? "neutral"]}>{e.before}</span>
                </dd>
                <dt className={DT}>After</dt>
                <dd className="m-0">
                  <span className={TONE[e.afterTone ?? "neutral"]}>{e.after}</span>
                </dd>
              </dl>
            </div>
          )}
          <div>
            <h3 className={H3}>Details</h3>
            <dl className={DL}>
              {details.map(([label, value, mono]) => (
                <div key={label} className="contents">
                  <dt className={DT}>{label}</dt>
                  <dd className={`m-0 [overflow-wrap:anywhere] text-ink ${mono ? "mono text-xs" : ""}`}>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <h3 className={H3}>Integrity</h3>
            <dl className={DL}>
              {e.model && (
                <>
                  <dt className={DT}>Model</dt>
                  <dd className={`${DD_MONO} text-ink`}>{e.model}</dd>
                </>
              )}
              <dt className={DT}>Input hash</dt>
              <dd className={`${DD_MONO} text-ink`} title={`sha256:${e.inputFull}`}>
                {shortHash(e.inputFull)}
              </dd>
              <dt className={DT}>Entry hash</dt>
              <dd className={`${DD_MONO} text-ink`} title={`sha256:${e.hash}`}>
                {shortHash(e.hash)}
              </dd>
              <dt className={DT}>Previous</dt>
              <dd className={`${DD_MONO} text-muted`}>{/^0+$/.test(e.prev) ? "genesis" : shortHash(e.prev)}</dd>
              <dt className={DT}>Entry no.</dt>
              <dd className={`${DD_MONO} text-muted`}>{e.seq}</dd>
            </dl>
            {e.inv && (
              <Link
                href={routes.invoice(e.invId ?? "inv-001")}
                className="lnk mt-3 inline-flex min-h-9 items-center gap-1 text-sm font-medium"
              >
                Open invoice {e.inv}
                <ChevronRight size={14} />
              </Link>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
