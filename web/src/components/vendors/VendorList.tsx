import type { DocIndex, VendorEntry } from "./model";
import { BLACKLISTED_COUNT, notPayCount, UNKNOWN, VENDOR_ENTRIES } from "./model";
import { BTN_GHOST } from "./ui";
import { useT, type T } from "@/lib/i18n";

export type Filter = "all" | "invoices" | "flagged" | "blacklisted";

interface Props {
  sel: string | null;
  onSelect: (key: string) => void;
  q: string;
  setQ: (q: string) => void;
  filter: Filter;
  setFilter: (f: Filter) => void;
  shown: readonly VendorEntry[];
  idx: DocIndex;
  counts: Record<"invoices" | "flagged", number>;
}

const rowClass = (on: boolean) =>
  `flex w-full items-center gap-3 border-0 px-4 py-2.5 text-left hover:bg-hover! active:bg-hover! ${
    on ? "bg-hover shadow-[inset_3px_0_0_#171717]" : "bg-white"
  }`;

const invoices = (t: T, n: number) => (n === 1 ? t("1 invoice") : t("{n} invoices", { n }));

/** Right-hand flag on a row: how many invoices are not to be paid. */
function Flag({ bad }: { bad: number }) {
  const t = useT();
  if (!bad) return null;
  return (
    <span className="num flex-none rounded-[8px] bg-stop-bg px-2 py-[1px] text-[12px] font-medium whitespace-nowrap text-stop">{t("{n} don’t pay", { n: bad })}</span>
  );
}

export function VendorList({ sel, onSelect, q, setQ, filter, setFilter, shown, idx, counts }: Props) {
  const t = useT();
  const chips: [Filter, string, number][] = [
    ["invoices", "With invoices", counts.invoices],
    ["flagged", "Flagged", counts.flagged],
    ...(BLACKLISTED_COUNT ? [["blacklisted", "Blacklisted", BLACKLISTED_COUNT] as [Filter, string, number]] : []),
    ["all", "All|vendors", VENDOR_ENTRIES.length],
  ];
  const showUnknown = filter !== "blacklisted" && !q.trim() && idx.unknownCount > 0;

  return (
    <section
      aria-labelledby="vl-title"
      className="sticky top-6 flex max-h-[calc(100vh-48px)] max-w-[400px] min-w-0 flex-[1_1_320px] flex-col overflow-hidden rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white max-[900px]:static max-[900px]:max-h-[60vh]"
    >
      <h2 id="vl-title" className="sr-only">
        {t("Vendor list")}
      </h2>
      <div className="flex flex-col gap-2.5 border-b border-[rgba(23,23,23,0.10)] p-3">
        <div className="relative">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="absolute top-3 left-3.5">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
          <input
            id="vsearch"
            type="search"
            aria-label={t("Search vendors")}
            value={q}
            onChange={(ev) => setQ(ev.target.value)}
            placeholder={t("Search name, V-0027 or UID")}
            autoComplete="off"
            className="box-border h-10 w-full rounded-[8px] border border-line-strong bg-white pr-3.5 pl-[38px] text-[14px] text-ink"
          />
        </div>
        <div role="group" aria-label={t("Filter vendors")} className="flex flex-wrap gap-1.5">
          {chips.map(([id, label, count]) => {
            const on = filter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                aria-pressed={on}
                className={`h-8 rounded-[8px] px-2.5 text-[13px] font-medium ${
                  on ? "border border-ink bg-ink text-white" : "border border-line-strong bg-white text-body hover:bg-hover"
                }`}
              >
                {t(label)} <span className="num opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-h-0 flex-auto overflow-y-auto">
        {showUnknown && (
          <button
            type="button"
            onClick={() => onSelect(UNKNOWN)}
            aria-pressed={sel === UNKNOWN}
            className={`${rowClass(sel === UNKNOWN)} border-b border-[rgba(23,23,23,0.10)]!`}
          >
            <span className="flex min-w-0 flex-auto flex-col">
              <span className="text-[14px] leading-[1.35] font-medium text-stop">{t("Unknown vendors")}</span>
              <span className="text-[12px] text-muted">{t("Not in the database · {invoices}", { invoices: invoices(t, idx.unknownCount) })}</span>
            </span>
            <Flag bad={idx.unknownCount} />
          </button>
        )}

        {shown.length === 0 && (
          <div role="status" className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <p className="m-0 font-medium text-ink">{q.trim() ? t("No vendor matches “{q}”", { q: q.trim() }) : t("No vendors in this filter")}</p>
            <button
              type="button"
              onClick={() => {
                setQ("");
                setFilter("all");
              }}
              className={`mt-1 min-h-9 px-4 text-[13px] ${BTN_GHOST}`}
            >
              {t("Clear search and filters")}
            </button>
          </div>
        )}

        <ul className="m-0 flex list-none flex-col p-0">
          {shown.map((e) => {
            const on = sel === e.id;
            const docs = idx.byVendor.get(e.v.vendor_key);
            const n = docs?.length ?? 0;
            const bad = notPayCount(docs);
            const name = e.v.name ? e.name : t(e.name);
            return (
              <li key={e.id} className="border-b border-[rgba(23,23,23,0.06)] bg-white last:border-b-0">
                <button
                  type="button"
                  onClick={() => onSelect(e.id)}
                  aria-pressed={on}
                  aria-label={[
                    name,
                    e.id,
                    invoices(t, n),
                    bad ? t("{n} not to pay", { n: bad }) : "",
                    e.bl ? t("blacklisted") : "",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  className={rowClass(on)}
                >
                  <span className="flex min-w-0 flex-auto flex-col">
                    <span className={`truncate text-[14px] leading-[1.35] font-medium ${e.v.name ? "text-ink" : "text-muted"}`}>{name}</span>
                    <span className="text-[12px] text-muted">
                      <span className="mono">{e.id}</span>
                      <span className="num"> · {n ? invoices(t, n) : t("no invoices")}</span>
                      {e.bl && <span className="ml-2 font-medium text-stop">{t("Blacklisted")}</span>}
                    </span>
                  </span>
                  <Flag bad={bad} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
