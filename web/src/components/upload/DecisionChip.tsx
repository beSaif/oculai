import type { ReactNode } from "react";
import type { Decision } from "@/lib/types";

const CHIP: Record<Decision, { label: string; cls: string }> = {
  pay: { label: "Pay", cls: "text-pay bg-pay-bg" },
  review: { label: "Needs review", cls: "text-review bg-review-bg" },
  not_pay: { label: "Don't pay", cls: "text-stop bg-stop-bg" },
};

export function chipLabel(d: Decision): string {
  return CHIP[d].label;
}

/** The decision chip of Upload.dc.html (`chip()` in its script). */
export function DecisionChip({ decision, children }: { decision: Decision; children?: ReactNode }) {
  const c = CHIP[decision];
  return (
    <span
      className={`inline-flex items-center gap-[5px] rounded-lg px-2.5 py-[3px] text-xs leading-4 font-medium whitespace-nowrap ${c.cls}`}
    >
      {children}
      {c.label}
    </span>
  );
}
