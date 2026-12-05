"use client";

import { demoMode, useDemoMode } from "@/lib/demo-mode";
import { PILL_P, Switch } from "./ui";

const BEATS = [
  ["Invoices", "Every invoice sorted overdue-first, with Pay / Don’t pay views and model/payment risk filters."],
  ["Invoice", "A phone photo straightened, the standardized sheet, the fields and where each is printed, the checks and telemetry."],
  ["Vendors", "The vendor master every invoice is checked against."],
  ["Accuracy", "How the decisions score on the train set and held-out benchmarks."],
  ["Audit log", "Every correction and decision, with who and when."],
] as const;

/**
 * Demo mode: a guided tour for presenting. Applies at once and is remembered in this browser;
 * like the data set, it is a demo switch, not part of the saved settings.
 */
export function DemoSection() {
  const on = useDemoMode();
  return (
    <div className="flex flex-col gap-5 px-6 py-5 max-[720px]:p-4">
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <div id="demo-l" className="text-[15px] font-medium text-ink">
            Demo mode
          </div>
          <p className="mt-0.5 mb-0 text-[13px] leading-5 text-body">
            Shows a <span className="font-medium text-ink">Guided demo</span> button on every screen; <kbd className="mono rounded border border-line-strong px-1 text-xs">D</kbd> starts it too.
            The tour dims the screen around one thing at a time, says what it is in one line, and clicks through the app
            like a person would. <kbd className="mono rounded border border-line-strong px-1 text-xs">→</kbd> next,{" "}
            <kbd className="mono rounded border border-line-strong px-1 text-xs">←</kbd> back,{" "}
            <kbd className="mono rounded border border-line-strong px-1 text-xs">Esc</kbd> ends.
          </p>
        </div>
        <Switch on={on} onToggle={() => demoMode.set(!on)} labelledBy="demo-l" />
      </div>

      <ol className="m-0 flex list-none flex-col p-0">
        {BEATS.map(([ch, what], i) => (
          <li key={ch} className="flex items-baseline gap-3 border-t border-[rgba(23,23,23,0.08)] py-2.5 text-[13px] leading-5">
            <span className="mono inline-flex h-5 min-w-5 flex-none items-center justify-center rounded-md bg-ink px-1.5 text-[11px] text-white">{i + 1}</span>
            <span className="w-20 flex-none font-medium text-ink">{ch}</span>
            <span className="text-body">{what}</span>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => demoMode.start(0)} className={`${PILL_P} px-3.5`}>
          Start the guided demo
        </button>
        <span className="text-[13px] text-muted">It runs on the train set, where the right answers are known, and switches to it if needed.</span>
      </div>
    </div>
  );
}
