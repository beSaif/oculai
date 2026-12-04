import type { DocIndex, VendorEntry } from "./model";
import { BLACKLISTED_COUNT, UNKNOWN, VENDOR_ENTRIES } from "./model";
import { BTN_GHOST, IconNo, Pill } from "./ui";

export type Filter = "all" | "invoices" | "blacklisted";

interface Props {
  sel: string | null;
  onSelect: (key: string) => void;
  q: string;
  setQ: (q: string) => void;
  filter: Filter;
  setFilter: (f: Filter) => void;
  shown: readonly VendorEntry[];
  idx: DocIndex;
  withInvoices: number;
  setLabel: string;
}

const Chevron = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="flex-none">
    <path d="M9 6l6 6-6 6" />
  </svg>
);

const rowClass = (on: boolean) =>
  `flex w-full items-center gap-4 border-0 px-4 py-3.5 text-left hover:bg-hover! active:bg-hover! ${
    on ? "bg-hover shadow-[inset_0_0_0_1.5px_#171717]" : "bg-white"
  }`;

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function VendorList({ sel, onSelect, q, setQ, filter, setFilter, shown, idx, withInvoices, setLabel }: Props) {
  // No vendor in the database is on the blacklist today; the chip shows only when one is.
  const chips: [Filter, string, number][] = [
    ["all", "All", VENDOR_ENTRIES.length],
    ["invoices", "With invoices", withInvoices],
    ...(BLACKLISTED_COUNT ? [["blacklisted", "Blacklisted", BLACKLISTED_COUNT] as [Filter, string, number]] : []),
  ];
  const showUnknown = filter === "all" && !q.trim() && idx.unknownCount > 0;

  return (
    <section
      aria-labelledby="vl-title"
      className="max-w-[460px] min-w-0 flex-[1_1_360px] rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white"
    >
      <div className="flex flex-col gap-3 border-b border-[rgba(23,23,23,0.10)] px-4 pt-4 pb-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="vl-title" className="m-0 text-[16px] font-medium text-ink">
            Company database
          </h2>
          <span className="num text-[13px] text-muted">
            {shown.length} of {VENDOR_ENTRIES.length}
          </span>
        </div>
        <div>
          <label htmlFor="vsearch" className="mb-1 block text-[13px] font-medium text-body">
            Search vendors
          </label>
          <div className="relative">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="absolute top-3 left-3.5">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-4-4" />
            </svg>
            <input
              id="vsearch"
              type="search"
              value={q}
              onChange={(ev) => setQ(ev.target.value)}
              placeholder="Name, vendor ID or UID"
              autoComplete="off"
              className="box-border h-10 w-full rounded-[8px] border border-line-strong bg-white pr-3.5 pl-[38px] text-[14px] text-ink"
            />
          </div>
        </div>
        <div role="group" aria-label="Filter vendors" className="flex flex-wrap gap-1.5">
          {chips.map(([id, label, count]) => {
            const on = filter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                aria-pressed={on}
                className={`min-h-9 rounded-[8px] px-3 text-[13px] font-medium ${
                  on ? "border border-ink bg-ink text-white" : "border border-line-strong bg-white text-body"
                }`}
              >
                {label} <span className="num opacity-80">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {showUnknown && (
        <div className="border-b border-[rgba(23,23,23,0.10)] bg-white">
          <button
            type="button"
            onClick={() => onSelect(UNKNOWN)}
            aria-pressed={sel === UNKNOWN}
            className={rowClass(sel === UNKNOWN)}
          >
            <span className="flex min-w-0 flex-auto flex-col gap-1.5">
              <span className="text-[14px] leading-[1.35] font-medium text-ink">Unknown vendors</span>
              <span className="num text-[13px] text-muted">
                {plural(idx.unknownCount, "invoice")} in the {setLabel.toLowerCase()} from {plural(idx.unknown.length, "name")}
              </span>
              <span className="mt-1 flex">
                <Pill tone="red" icon={<IconNo />}>
                  Not in the company database
                </Pill>
              </span>
            </span>
            <Chevron />
          </button>
        </div>
      )}

      {shown.length === 0 && (
        <div role="status" className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <p className="m-0 font-medium text-ink">{q.trim() ? `No vendor matches "${q.trim()}"` : "No vendors in this filter"}</p>
          <p className="m-0 max-w-[300px] text-[13px] text-muted">
            Search by name, vendor ID (V-0027) or UID. A supplier that is only on an invoice is listed under Unknown vendors.
          </p>
          <button
            type="button"
            onClick={() => {
              setQ("");
              setFilter("all");
            }}
            className={`mt-1 min-h-9 px-4 text-[13px] ${BTN_GHOST}`}
          >
            Clear search and filters
          </button>
        </div>
      )}

      <ul className="m-0 flex list-none flex-col p-0">
        {shown.map((e) => {
          const on = sel === e.id;
          const n = idx.byVendor.get(e.v.vendor_key)?.length ?? 0;
          return (
            <li key={e.id} className="border-b border-[rgba(23,23,23,0.08)] bg-white">
              <button
                type="button"
                onClick={() => onSelect(e.id)}
                aria-pressed={on}
                aria-label={`${e.name}, ${e.id}, UID ${e.v.uid}, ${plural(n, "invoice")}${e.bl ? ", blacklisted" : ""}`}
                className={rowClass(on)}
              >
                <span className="flex min-w-0 flex-auto flex-col gap-1.5">
                  <span className={`text-[14px] leading-[1.35] font-medium ${e.v.name ? "text-ink" : "text-muted"}`}>{e.name}</span>
                  <span className="flex flex-wrap gap-x-2.5 gap-y-1 text-[13px] text-muted">
                    <span className="mono text-[12px]">{e.id}</span>
                    <span className="mono text-[12px]">{e.v.uid}</span>
                    <span className="num">{plural(n, "invoice")}</span>
                  </span>
                  {e.bl && (
                    <span className="mt-1 flex">
                      <Pill tone="red" icon={<IconNo />}>
                        Blacklisted
                      </Pill>
                    </span>
                  )}
                </span>
                <Chevron />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
