import type { DatasetState } from "@/lib/dataset-store";
import { blacklistOfGroup, plainReason, type UnknownGroup } from "./model";
import { DocTable, FADE, H3, IconNo, Pill } from "./ui";

/** Invoices whose UID is missing or not in the company database, grouped by the name on the invoice. */
export function UnknownVendorPanel({ groups, count, S, setLabel }: { groups: readonly UnknownGroup[]; count: number; S: DatasetState; setLabel: string }) {
  return (
    <div className={`rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white ${FADE}`}>
      <div className="border-b border-[rgba(23,23,23,0.10)] px-6 pt-6 pb-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="m-0 text-[22px] leading-[1.25] font-medium text-ink">Unknown vendors</h2>
          <Pill tone="red" icon={<IconNo />}>
            Not in the company database
          </Pill>
        </div>
        <p className="mt-1.5 mb-0 text-muted">
          {count === 1 ? "1 invoice" : `${count} invoices`} in the {setLabel.toLowerCase()} {count === 1 ? "has" : "have"} no UID, or a UID
          no vendor in the company database has. Grouped by the name on the invoice. These are not paid.
        </p>
      </div>
      <div className="flex flex-col gap-6 p-6">
        {groups.length === 0 && <p className="m-0 text-body">Every invoice matches a vendor in the company database.</p>}
        {groups.map((g) => {
          const bl = blacklistOfGroup(g);
          return (
            <section key={g.name} aria-label={g.name} className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h3 className={H3}>{g.name}</h3>
                <span className="mono text-[12px] text-muted">{g.uids.length ? g.uids.join(", ") : "No UID on the invoice"}</span>
                {bl && (
                  <Pill tone="red" icon={<IconNo />}>
                    Blacklisted: {plainReason(bl.reason)}
                  </Pill>
                )}
              </div>
              <DocTable docs={g.docs} S={S} />
            </section>
          );
        })}
      </div>
    </div>
  );
}
