"use client";

import { useState, type ReactNode } from "react";
import { usePlanToast } from "./store";

const icon = (size: number, sw: number, children: ReactNode) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);

export const ICON = {
  why: icon(
    15,
    1.6,
    <>
      <path d="M9 18h6" />
      <path d="M10 21h4" />
      <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
    </>,
  ),
  cal: icon(
    15,
    1.6,
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>,
  ),
  bell: icon(
    15,
    1.6,
    <>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
      <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
    </>,
  ),
  ok: icon(14, 2, <path d="m5 12 5 5 9-10" />),
  chev: icon(14, 1.8, <path d="m6 9 6 6 6-6" />),
};

/** The plan's last confirmation, bottom centre. */
export function PlanToastHost() {
  const t = usePlanToast();
  return (
    <div role="status" aria-live="polite" className="pp-toast-host">
      {t && (
        <div key={t.id} className="pp-toast">
          {t.text}
          {t.warn && (
            <>
              {" "}
              <b>{t.warn}</b>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** A CHF amount that is applied on blur or Enter, not on every keystroke. */
export function AmountInput({ id, value, step, onCommit }: { id: string; value: number; step: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft != null) onCommit(+draft);
    setDraft(null);
  };
  return (
    <div className="pp-in">
      <span>CHF</span>
      <input
        id={id}
        type="number"
        min={0}
        step={step}
        inputMode="numeric"
        value={draft ?? String(value)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </div>
  );
}
