"use client";

import { useState } from "react";

export function KaggleExport() {
  const [done, setDone] = useState(false);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => setDone(true)}
        className="box-border inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-ink bg-ink px-4 text-sm font-medium text-white no-underline"
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <path d="m7 10 5 5 5-5" />
          <path d="M12 15V3" />
        </svg>
        {done ? "submission.csv ready" : "Export submission.csv"}
      </button>
      <span className="text-[13px] text-muted">
        {done ? "[N] rows · checked against the sample submission header" : "Score on the leaderboard: [YOUR SCORE]"}
      </span>
    </div>
  );
}
