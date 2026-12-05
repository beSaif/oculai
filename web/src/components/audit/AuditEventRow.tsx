import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import type { LogEvent } from "@/lib/dataset-store";
import { DOC_FIELDS, isMono, showField, type DocField } from "@/lib/dataset";
import { routes } from "@/lib/routes";
import { useLocale, useT, type Locale, type T } from "@/lib/i18n";
import { ChevronRight, KindIcon } from "./icons";
import { kindOf, type AuditKind } from "./model";

const ICON_COLOR: Record<AuditKind, string> = {
  released: "text-pay",
  blocked: "text-stop",
  reopened: "text-body",
  corrected: "text-review",
  settings: "text-body",
  uploaded: "text-body",
};

/** How an upload was read, after its file name. */
const READ_WITH = {
  text: "read from the PDF’s text",
  ocr: "read with local OCR",
  vision: "read by the local vision model",
  none: "fields left empty",
} as const;

const LABEL = Object.fromEntries(DOC_FIELDS.map((f) => [f.k, f.label])) as Record<DocField, string>;
/** "Invoice date" reads "invoice date" mid-sentence; IBAN, UID and ZIP stay as they are, and so do German nouns. */
const fieldWord = (k: DocField, t: T, locale: Locale) => {
  const l = t(LABEL[k]);
  return locale === "de" || l === l.toUpperCase() ? l : l[0].toLowerCase() + l.slice(1);
};

/** A translated sentence with React nodes in its `{name}` slots, so word order can follow the language. */
function rich(template: string, parts: Record<string, ReactNode>): ReactNode {
  return template.split(/(\{\w+\})/).map((seg, i) => {
    const m = /^\{(\w+)\}$/.exec(seg);
    return <Fragment key={i}>{m && m[1] in parts ? parts[m[1]] : seg}</Fragment>;
  });
}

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
  const t = useT();
  const locale = useLocale();
  if (e.kind === "reopen") return <>{t("Reopened")}</>;
  if (e.kind === "policy") {
    if (e.action === "saved")
      return <>{t("Saved settings: {sections}", { sections: (e.sections ?? []).map((s) => t(s)).join(", ") || "—" })}</>;
    // The check's name is the company's own text: never translated.
    const name = <span className="font-medium">{e.name}</span>;
    const tpl = {
      created: "Added custom check {name}",
      edited: "Changed custom check {name}",
      deleted: "Deleted custom check {name}",
      enabled: "Turned on custom check {name}",
      disabled: "Turned off custom check {name}",
    }[e.action];
    return <>{rich(t(tpl), { name })}</>;
  }
  if (e.kind === "upload")
    return (
      <>
        {rich(t("Uploaded {file}"), { file: <span className="mono text-[13px] font-medium">{e.name}</span> })}
        <span className="text-muted"> · {t(READ_WITH[e.method])}</span>
      </>
    );
  if (e.kind === "decide") {
    const word = t(e.dec === "released" ? "Released" : "Blocked");
    return e.against ? (
      <>
        {word}, <span className="text-review">{t("against the recommendation")}</span>
      </>
    ) : (
      <>{word}</>
    );
  }
  const field = fieldWord(e.k, t, locale);
  if (e.from == null) return <>{rich(t("Added {field} {value}"), { field, value: <Value k={e.k} v={e.to} /> })}</>;
  if (e.to == null) return <>{rich(t("Removed {field} {value}"), { field, value: <Value k={e.k} v={e.from} /> })}</>;
  return (
    <>
      {rich(t("Corrected {field} from {from} to {to}"), {
        field,
        from: <Value k={e.k} v={e.from} />,
        to: <Value k={e.k} v={e.to} />,
      })}
    </>
  );
}

type Props = { e: LogEvent; invoice: { label: string; note: string | null } };

/** One thing a person did in this session: who did it, and the invoice it was done on. */
export function AuditEventRow({ e, invoice }: Props) {
  const t = useT();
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
            <span className="sr-only">{t("By")} </span>
            {e.by}
          </span>
        </span>
        <Link
          href={e.kind === "policy" ? routes.settings : routes.invoice(e.id)}
          className="lnk inline-flex min-h-9 min-w-0 items-center gap-1 text-sm font-medium max-[720px]:col-start-2"
        >
          <span className="min-w-0 truncate">{e.kind === "policy" ? t("Settings") : invoice.label}</span>
          {e.kind !== "policy" && invoice.note && <span className="flex-none font-normal text-muted">· {invoice.note}</span>}
          <ChevronRight size={14} className="flex-none" />
        </Link>
      </div>
    </li>
  );
}
