import Link from "next/link";
import type { LogEvent } from "@/lib/dataset-store";
import { DOC_FIELDS, isMono, showField, type DocField } from "@/lib/dataset";
import { routes } from "@/lib/routes";
import { ChevronRight, KindIcon } from "./icons";
import { kindOf, type AuditKind } from "./model";

const ICON_COLOR: Record<AuditKind, string> = {
  released: "text-pay",
  blocked: "text-stop",
  reopened: "text-body",
  corrected: "text-review",
};

const LABEL = Object.fromEntries(DOC_FIELDS.map((f) => [f.k, f.label])) as Record<DocField, string>;
/** "Invoice date" reads "invoice date" mid-sentence; IBAN, UID and ZIP stay as they are. */
const fieldWord = (k: DocField) => {
  const l = LABEL[k];
  return l === l.toUpperCase() ? l : l[0].toLowerCase() + l.slice(1);
};

const pad = (n: number) => String(n).padStart(2, "0");
export const timeOf = (t: string) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

function Value({ k, v }: { k: DocField; v: string | null }) {
  return <span className={`font-medium ${isMono(k) ? "mono text-[13px]" : ""}`}>{showField(k, v)}</span>;
}

/** What happened, in plain words. */
function What({ e }: { e: LogEvent }) {
  if (e.kind === "reopen") return <>Reopened</>;
  if (e.kind === "decide") {
    const word = e.dec === "released" ? "Released" : "Blocked";
    return e.against ? (
      <>
        {word}, <span className="text-review">against the recommendation</span>
      </>
    ) : (
      <>{word}</>
    );
  }
  const w = fieldWord(e.k);
  if (e.from == null)
    return (
      <>
        Added {w} <Value k={e.k} v={e.to} />
      </>
    );
  if (e.to == null)
    return (
      <>
        Removed {w} <Value k={e.k} v={e.from} />
      </>
    );
  return (
    <>
      Corrected {w} from <Value k={e.k} v={e.from} /> to <Value k={e.k} v={e.to} />
    </>
  );
}

type Props = { e: LogEvent; invoice: { label: string; note: string | null } };

/** One thing a person did in this session: who did it, and the invoice it was done on. */
export function AuditEventRow({ e, invoice }: Props) {
  const kind = kindOf(e);
  return (
    <li className="border-t border-[rgba(23,23,23,0.06)]">
      <div className="grid min-h-[52px] grid-cols-[80px_minmax(0,1fr)_minmax(0,180px)_minmax(0,320px)] items-center gap-4 py-2 pr-4 pl-4 transition-colors duration-150 ease-out-soft hover:bg-page motion-reduce:transition-none max-[720px]:grid-cols-[64px_minmax(0,1fr)] max-[720px]:gap-y-1">
        <span className="mono num text-[13px] text-body">{timeOf(e.t)}</span>
        <span className="inline-flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`inline-flex size-6 flex-none items-center justify-center rounded-full bg-hover ${ICON_COLOR[kind]}`}
          >
            <KindIcon kind={kind} />
          </span>
          <span className="[overflow-wrap:anywhere] text-ink">
            <What e={e} />
          </span>
        </span>
        <span className="inline-flex min-w-0 items-center gap-2 text-sm text-body max-[720px]:col-start-2">
          <span
            aria-hidden="true"
            className="inline-flex size-6 flex-none items-center justify-center rounded-md border border-line bg-hover text-[11px] font-medium text-ink"
          >
            {initialsOf(e.by)}
          </span>
          <span className="min-w-0 truncate">
            <span className="sr-only">By </span>
            {e.by}
          </span>
        </span>
        <Link
          href={routes.invoice(e.id)}
          className="lnk inline-flex min-h-9 min-w-0 items-center gap-1 text-sm font-medium max-[720px]:col-start-2"
        >
          <span className="min-w-0 truncate">{invoice.label}</span>
          {invoice.note && <span className="flex-none font-normal text-muted">· {invoice.note}</span>}
          <ChevronRight size={14} className="flex-none" />
        </Link>
      </div>
    </li>
  );
}
