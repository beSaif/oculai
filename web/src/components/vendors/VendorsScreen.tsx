"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useDataset } from "@/lib/dataset-store";
import { entryOf, indexDocs, notPayCount, UNKNOWN, VENDOR_ENTRIES, type VendorEntry } from "./model";
import { FADE_KEYFRAMES } from "./ui";
import { useT } from "@/lib/i18n";
import { UnknownVendorPanel } from "./UnknownVendorPanel";
import { VendorList, type Filter } from "./VendorList";
import { VendorRecordPanel } from "./VendorRecordPanel";

/** The company database: every vendor, the current data set's invoices per vendor, and past payments. `?v=` holds the selection. */
export function VendorsScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const S = useDataset();
  const t = useT();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("invoices");

  const { source, edits, policy } = S;
  const idx = useMemo(() => indexDocs({ source, edits, policy }), [source, edits, policy]);

  const flagged = useMemo(
    () => new Set(VENDOR_ENTRIES.filter((e) => e.bl || notPayCount(idx.byVendor.get(e.v.vendor_key)) > 0).map((e) => e.id)),
    [idx],
  );

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const keep: Record<Filter, (e: VendorEntry) => boolean> = {
      all: () => true,
      invoices: (e) => idx.byVendor.has(e.v.vendor_key),
      flagged: (e) => flagged.has(e.id),
      blacklisted: (e) => !!e.bl,
    };
    // A search looks through every vendor, whatever the filter.
    return VENDOR_ENTRIES.filter((e) => (t ? e.hay.includes(t) : keep[filter](e)));
  }, [q, filter, idx, flagged]);

  // Without a selection, open the first vendor that has invoices, so the record pane is never empty.
  const fallback = useMemo(() => VENDOR_ENTRIES.find((e) => idx.byVendor.has(e.v.vendor_key))?.id ?? null, [idx]);
  const sel = params.get("v") ?? fallback;
  const select = (key: string) => {
    const next = new URLSearchParams(params.toString());
    next.set("v", key);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const entry = sel && sel !== UNKNOWN ? entryOf(sel) : undefined;

  return (
    <main className="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-12 max-[640px]:px-4">
      <style>{FADE_KEYFRAMES}</style>
      <div className="mb-5">
        <h1 className="m-0 text-[24px] leading-[1.25] font-medium text-ink">{t("Vendors")}</h1>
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
          counts={{ invoices: idx.byVendor.size, flagged: flagged.size }}
        />
        <section aria-label={t("Vendor record")} className="min-w-0 flex-[999_1_560px]">
          {sel === UNKNOWN ? (
            <UnknownVendorPanel groups={idx.unknown} S={S} />
          ) : entry ? (
            <VendorRecordPanel key={entry.id} e={entry} docs={idx.byVendor.get(entry.v.vendor_key) ?? []} S={S} source={source} />
          ) : (
            <div className="rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white px-8 py-16 text-center text-muted">
              <p className="m-0 text-[16px] font-medium text-ink">{sel ? t("No vendor {id} in the company database", { id: sel }) : t("No vendor selected")}</p>
              <p className="mt-1 mb-0 text-[14px]">{t("Pick a vendor from the list to see its UID, IBAN on file, invoices and past payments.")}</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
