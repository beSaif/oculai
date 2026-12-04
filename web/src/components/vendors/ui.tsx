import type { ReactNode } from "react";

export type Tone = "green" | "amber" | "red" | "grey";

const TONE: Record<Tone, string> = {
  green: "bg-pay-bg text-pay",
  amber: "bg-review-bg text-review",
  red: "bg-stop-bg text-stop",
  grey: "bg-hover text-body",
};

/** Small status pill with an optional 12px icon. */
export function Pill({ tone, icon, children }: { tone: Tone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-[5px] rounded-[8px] py-[2px] pr-[10px] pl-[8px] text-[12px] font-medium whitespace-nowrap ${TONE[tone]}`}
    >
      {icon}
      {children}
    </span>
  );
}

const small = (children: ReactNode) => (
  <svg
    aria-hidden="true"
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.25"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);

export const IconWarn = () =>
  small(
    <>
      <path d="M12 3l10 18H2z" />
      <path d="M12 10v4M12 17.5v.5" />
    </>,
  );
export const IconClock = () =>
  small(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>,
  );
export const IconOk = () =>
  small(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l2.5 2.5L16 9.5" />
    </>,
  );
export const IconNo = () =>
  small(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M6 18L18 6" />
    </>,
  );
export const IconExcl = () =>
  small(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6M12 16.5v.5" />
    </>,
  );

export function ErrIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6M12 16.5v.5" />
    </svg>
  );
}

/** Button looks from the design (.b-blue, .b-red, .b-ghost). */
export const BTN_DARK =
  "rounded-[8px] border border-ink bg-ink font-medium text-white hover:border-[#2a2a2a] hover:bg-[#2a2a2a] active:bg-black";
export const BTN_RED =
  "rounded-[8px] border border-stop bg-stop font-medium text-white hover:border-[#912018] hover:bg-[#912018]";
export const BTN_GHOST =
  "rounded-[8px] border border-line-strong bg-white font-medium text-body hover:border-muted hover:bg-hover";

/** `fade` animation from the design. */
export const FADE = "motion-safe:animate-[vfade_150ms_cubic-bezier(0.22,1,0.36,1)]";
export const FADE_KEYFRAMES =
  "@keyframes vfade{from{opacity:0;transform:translateY(2px)}to{opacity:1;transform:none}}";

/** Pass `true` for the selected/checked etc. aria strings. */
export const H3 = "m-0 text-[15px] font-medium text-ink";
export const CARD_LINE = "border border-[rgba(23,23,23,0.10)]";
