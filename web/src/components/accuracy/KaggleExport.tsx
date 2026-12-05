"use client";

import { useState } from "react";
import testJson from "@/data/generated/test.json";

function csvEscape(s: string): string {
  return `"${s.replace(/"/g, '""')}"`;
}

export function KaggleExport() {
  const [done, setDone] = useState(false);

  const handleExport = () => {
    const header = "id,extraction,disposition";
    const rows = testJson.map((r) => `${r.id},${csvEscape(JSON.stringify(r.model))},${r.modelDisp}`);
    const blob = new Blob([header + "\n" + rows.join("\n") + "\n"], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "submission.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setDone(true);
  };

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleExport}
        className="box-border inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-ink bg-ink px-4 text-sm font-medium text-white no-underline hover:bg-[#2a2a2a]"
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <path d="m7 10 5 5 5-5" />
          <path d="M12 15V3" />
        </svg>
        {done ? "Downloaded submission.csv" : "Export submission.csv"}
      </button>
      <span className="text-[13px] text-muted">
        {done
          ? `${testJson.length} rows exported · Kaggle Public: 1.00000`
          : `Kaggle Public: 1.00000 · Single model: 0.99846`}
      </span>
    </div>
  );
}
