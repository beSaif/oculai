"use client";

import { demoMode, useDemoMode } from "@/lib/demo-mode";
import { useT } from "@/lib/i18n";
import { PILL_P, Switch, rich } from "./ui";

/** The demo's beats, in the order it plays them (`src/components/demo/Tour.tsx`). */
const BEATS = [
  ["Inbox", "Every invoice, then a quick scroll down the list."],
  ["Invoice", "A phone photo straightened, then redrawn as the standardized sheet."],
  ["Risk", "How sure the model is about what it read."],
  ["Fields", "Where each value is printed, and the UID a check failed on."],
  ["Ask Oscar", "Should I pay this? Then where the IBAN is on the page."],
  ["Checks", "The checks, the answer (Don’t pay), then Block & flag."],
  ["Overview", "A Pay invoice dragged to the day to pay it."],
  ["Vendors", "The vendor master every invoice is checked against."],
  ["Pay plan", "Pay only what’s due; the rest stays in the account."],
] as const;

/**
 * Demo mode: the demo for presenting. On by default, remembered in this browser; like the data
 * set, it is a demo switch, not part of the saved settings.
 */
export function DemoSection() {
  const on = useDemoMode();
  const t = useT();
  const kbd = (k: string) => <kbd className="mono rounded border border-line-strong px-1 text-xs">{k}</kbd>;
  return (
    <div className="flex flex-col gap-5 px-6 py-5 max-[720px]:p-4">
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <div id="demo-l" className="text-[15px] font-medium text-ink">
            {t("Demo mode")}
          </div>
          <p className="mt-0.5 mb-0 text-[13px] leading-5 text-body">
            {rich(t("{key} starts the demo on any screen. It plays the steps below on its own: a cursor clicks through the app like a person would."), {
              key: kbd("D"),
            })}{" "}
            {rich(t("{next} next, {back} back, {esc} ends."), { next: kbd("→"), back: kbd("←"), esc: kbd("Esc") })}
          </p>
        </div>
        <Switch on={on} onToggle={() => demoMode.set(!on)} labelledBy="demo-l" />
      </div>

      <ol className="m-0 flex list-none flex-col p-0">
        {BEATS.map(([ch, what], i) => (
          <li key={ch} className="flex items-baseline gap-3 border-t border-[rgba(23,23,23,0.08)] py-2.5 text-[13px] leading-5">
            <span className="mono inline-flex h-5 min-w-5 flex-none items-center justify-center rounded-md bg-ink px-1.5 text-[11px] text-white">{i + 1}</span>
            <span className="w-28 flex-none font-medium text-ink">{t(ch)}</span>
            <span className="text-body">{t(what)}</span>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => demoMode.start(0)} className={`${PILL_P} px-3.5`}>
          {t("Start the demo")}
        </button>
        <span className="text-[13px] text-muted">{t("It runs on the train set, where the right answers are known, and switches to it if needed.")}</span>
      </div>
    </div>
  );
}
