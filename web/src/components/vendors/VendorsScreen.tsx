"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { COMPANY_DB, sourceLabel } from "@/lib/dataset";
import { useDataset } from "@/lib/dataset-store";
import { entryOf, indexDocs, UNKNOWN, VENDOR_ENTRIES } from "./model";
import { FADE_KEYFRAMES } from "./ui";
import { UnknownVendorPanel } from "./UnknownVendorPanel";
import { VendorList, type Filter } from "./VendorList";
import { VendorRecordPanel } from "./VendorRecordPanel";

/** The company database: every vendor, the current data set's invoices per vendor, and past payments. `?v=` holds the selection. */
export function VendorsScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const S = useDataset();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const { source, edits } = S;
  const idx = useMemo(() => indexDocs({ source, edits }), [source, edits]);
  const setLabel = sourceLabel(source);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return VENDOR_ENTRIES.filter(
      (e) =>
        (!t || e.hay.includes(t)) &&
        (filter === "all" || (filter === "invoices" && idx.byVendor.has(e.v.vendor_key)) || (filter === "blacklisted" && !!e.bl)),
    );
  }, [q, filter, idx]);

  const sel = params.get("v");
  const select = (key: string) => {
    const next = new URLSearchParams(params.toString());
    next.set("v", key);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const entry = sel && sel !== UNKNOWN ? entryOf(sel) : undefined;

  return (
    <main className="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-24 max-[640px]:px-4 max-[640px]:pb-24">
      <style>{FADE_KEYFRAMES}</style>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h1 className="m-0 text-[24px] leading-[1.25] font-medium text-ink">Vendors</h1>
        <span className="num inline-flex items-center gap-1.5 text-[13px] text-muted">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <ellipse cx="12" cy="5" rx="8" ry="3" />
            <path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5" />
            <path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
          </svg>
          Company database: {VENDOR_ENTRIES.length} vendors, {COMPANY_DB.blacklist.length} on the blacklist, {COMPANY_DB.paid.length} past payments ·
          invoices from the {setLabel.toLowerCase()}
        </span>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <VendorList
          sel={sel}
          onSelect={select}
          q={q}
          setQ={setQ}
          filter={filter}
          setFilter={setFilter}
          shown={shown}
          idx={idx}
          withInvoices={idx.byVendor.size}
          setLabel={setLabel}
        />
        <section aria-label="Vendor record" className="min-w-0 flex-[999_1_560px]">
          {sel === UNKNOWN ? (
            <UnknownVendorPanel groups={idx.unknown} count={idx.unknownCount} S={S} setLabel={setLabel} />
          ) : entry ? (
            <VendorRecordPanel key={entry.id} e={entry} docs={idx.byVendor.get(entry.v.vendor_key) ?? []} S={S} setLabel={setLabel} />
          ) : (
            <div className="rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white px-8 py-16 text-center text-muted">
              <p className="m-0 text-[16px] font-medium text-ink">{sel ? `No vendor ${sel} in the company database` : "No vendor selected"}</p>
              <p className="mt-1 mb-0 text-[14px]">Pick a vendor from the list to see its UID, IBAN on file, invoices and past payments.</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
