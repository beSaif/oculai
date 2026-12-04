"use client";

import type { ReactNode } from "react";

const TABS = [
  ["checks", "Checks"],
  ["fields", "Extracted fields"],
] as const;
type Tab = (typeof TABS)[number][0];

/** Document wide on the left; the decision card on top of the right column, checks and fields tabbed under it. */
export function Inspector({
  doc,
  fields,
  checks,
  decision,
  tab,
  setTab,
}: {
  doc: ReactNode;
  fields: ReactNode;
  checks: ReactNode;
  decision: ReactNode;
  tab: Tab;
  setTab: (t: Tab) => void;
}) {
  const panels: Record<Tab, ReactNode> = { fields, checks };
  return (
    <div className="grid items-start gap-6 [grid-template-columns:minmax(0,3fr)_minmax(0,2fr)] max-[960px]:[grid-template-columns:minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-6">{doc}</div>
      <div className="flex min-w-0 flex-col gap-4">
        {decision}
        <div role="tablist" aria-label="Invoice details" className="flex gap-1 rounded-[10px] bg-hover p-1">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`min-h-9 flex-1 rounded-lg border-0 text-[13px] font-medium ${tab === key ? "bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "bg-transparent text-muted"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div role="tabpanel" className="max-h-[calc(100vh-120px)] min-h-[200px] overflow-auto rounded-lg">
          {panels[tab]}
        </div>
      </div>
    </div>
  );
}
