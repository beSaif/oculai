import type { Enriched, Filter } from "./model";
import { isKnown, selKey } from "./model";
import { BTN_DARK, BTN_GHOST, IconClock, IconWarn, Pill } from "./ui";
import type { SetV, VState } from "./VendorsScreen";

interface Props {
  S: VState;
  set: SetV;
  all: Enriched[];
  shown: Enriched[];
  qVal: string;
  q: string;
  reqOpen: boolean;
  listEmpty: boolean;
}

export function VendorList({ S, set, all, shown, qVal, q, reqOpen, listEmpty }: Props) {
  const chips: [Filter, string, number][] = [
    ["all", "All", all.length],
    ["risk", "Flagged", all.filter((e) => e.risk && isKnown(e.m)).length],
    ["bank", "Bank change", reqOpen ? 1 : 0],
    ["unknown", "Not in master", 1],
  ];

  return (
    <section
      aria-labelledby="vl-title"
      className="max-w-[460px] min-w-0 flex-[1_1_360px] rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white"
    >
      <div className="flex flex-col gap-3 border-b border-[rgba(23,23,23,0.10)] px-4 pt-4 pb-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="vl-title" className="m-0 text-[16px] font-medium text-ink">
            Vendor master
          </h2>
          <span className="num text-[13px] text-muted">
            {shown.length} of {all.length}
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
              value={qVal}
              onChange={(ev) => set({ q: ev.target.value })}
              placeholder="Name, vendor ID, UID or city"
              autoComplete="off"
              className="box-border h-10 w-full rounded-[8px] border border-line-strong bg-white pr-3.5 pl-[38px] text-[14px] text-ink"
            />
          </div>
        </div>
        <div role="group" aria-label="Filter vendors" className="flex flex-wrap gap-1.5">
          {chips.map(([id, label, count]) => {
            const on = S.filter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => set({ filter: id })}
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

      {listEmpty && (
        <div role="status" className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
            <path d="M8.5 11h5" />
          </svg>
          <p className="m-0 font-medium text-ink">{q ? `No vendor matches "${q}"` : "No vendors in this filter"}</p>
          <p className="m-0 max-w-[300px] text-[13px] text-muted">
            Check the spelling, or search by vendor ID (V-0377) or UID. A supplier that only exists on an invoice shows
            up as &quot;Not in master data&quot;.
          </p>
          <button
            type="button"
            onClick={() => set({ q: "", filter: "all", cleared: true })}
            className={`mt-1 min-h-9 px-4 text-[13px] ${BTN_GHOST}`}
          >
            Clear search and filters
          </button>
        </div>
      )}

      <ul className="m-0 flex list-none flex-col gap-3 p-4">
        {shown.map((e) => {
          const key = selKey(e);
          const on = S.sel === key;
          const unknown = !isKnown(e.m);
          const flags = unknown
            ? [{ label: "Not in master data", tone: "red" as const, red: true, amber: false }]
            : e.flags;
          const aria =
            e.m.name +
            ", " +
            (e.m.vid || "not in master data") +
            ", " +
            e.m.city +
            (e.flags.length ? ", flagged: " + e.flags.map((f) => f.label).join(", ") : "");
          return (
            <li key={key} className="overflow-hidden rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white">
              <button
                type="button"
                onClick={() => set({ sel: key, mode: null, err: "", triedSubmit: false })}
                aria-pressed={on}
                aria-label={aria}
                className={`flex w-full items-center gap-4 border-0 px-5 py-[18px] text-left hover:bg-hover! ${
                  on ? "rounded-[8px] bg-hover shadow-[inset_0_0_0_1.5px_#171717]" : "bg-white"
                }`}
              >
                <span className="flex min-w-0 flex-auto flex-col gap-1.5">
                  <span className="text-[14px] leading-[1.35] font-medium text-ink">{e.m.name}</span>
                  <span className="flex flex-wrap gap-x-2.5 gap-y-1 text-[13px] text-muted">
                    <span className="mono text-[12px]">{e.m.vid || "No vendor ID"}</span>
                    <span>
                      {e.m.city} · {e.m.cc}
                    </span>
                    <span className="num">{unknown ? "1 invoice" : `${e.count} invoices in 2026`}</span>
                  </span>
                  {flags.length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      {flags.map((f, i) => (
                        <Pill key={i} tone={f.tone} icon={f.red ? <IconWarn /> : f.amber ? <IconClock /> : null}>
                          {f.label}
                        </Pill>
                      ))}
                    </span>
                  )}
                </span>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="flex-none">
                  <path d="M9 6l6 6-6 6" />
                </svg>
              </button>
              {unknown && (
                <div className="flex flex-wrap items-center gap-2 px-5 pb-[18px]">
                  {!S.onboarding && (
                    <button
                      type="button"
                      onClick={() => set({ sel: "unknown", onboarding: true })}
                      className={`min-h-9 px-3.5 text-[13px] ${BTN_DARK}`}
                    >
                      Start onboarding
                    </button>
                  )}
                  <span className="text-[12px] text-muted">
                    {S.onboarding ? "Onboarding requested 4 Dec, 10:42" : "Invoice DF-0042 on hold"}
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="m-0 px-4 py-3 text-[12px] text-muted">EUR amounts converted at 0.94 CHF for 2026 spend.</p>
    </section>
  );
}
