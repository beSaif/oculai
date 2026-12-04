"use client";

import { useState } from "react";
import { STAGE_CHECKLIST } from "@/data/demo";

/** "Before you go on stage": a tickable checklist with a count of what is left. */
export function StageChecklist() {
  const [done, setDone] = useState<Record<number, boolean>>({});
  const left = STAGE_CHECKLIST.length - Object.values(done).filter(Boolean).length;

  return (
    <section aria-labelledby="h-before" className="rounded-lg border border-line bg-surface px-5 py-4">
      <h2 id="h-before" className="m-0 text-base leading-6 font-medium text-ink">
        Before you go on stage
      </h2>
      <ul role="list" className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
        {STAGE_CHECKLIST.map((label, i) => (
          <li key={label}>
            <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-5 text-body focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
              <input
                type="checkbox"
                checked={!!done[i]}
                onChange={() => setDone((d) => ({ ...d, [i]: !d[i] }))}
                className="m-0 mt-px size-[18px] accent-ink"
              />
              <span className={done[i] ? "text-subtle line-through" : undefined}>{label}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="m-0 mt-3 text-[13px] text-muted">{left ? `${left} left` : "Ready. Good luck."}</p>
    </section>
  );
}
