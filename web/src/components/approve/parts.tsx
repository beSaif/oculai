import type { ReactNode } from "react";

/** Shared bits of the phone approval screen (Mobile.dc.html). */

export const BTN_BLUE =
  "min-h-12 rounded-lg border-0 bg-ink px-6 text-[15px] font-medium text-white active:bg-black";
export const BTN_RED =
  "min-h-12 rounded-lg border-0 bg-stop px-6 text-[15px] font-medium text-white active:bg-[#912018]";
export const BTN_GHOST =
  "rounded-lg border border-[#d4d4d4] bg-surface text-body font-medium active:bg-hover";
export const CARD = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface p-4";
export const HDR = "flex-none border-b border-line bg-surface text-ink";

export const PILL = "inline-flex items-center gap-[5px] rounded-lg py-0.5 pr-2.5 pl-2 text-xs font-medium whitespace-nowrap";

type IconProps = { size?: number; stroke?: string; strokeWidth?: number; children: ReactNode };

export function Icon({ size = 12, stroke = "currentColor", strokeWidth = 2.25, children }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export const IconBlocked = ({ size = 12 }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="M6 18L18 6" />
  </Icon>
);

export const IconWarn = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v6M12 16.5v.5" />
  </Icon>
);

export const IconTick = () => (
  <Icon>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
);

export const IconCircleCheck = ({ size, stroke, strokeWidth }: { size: number; stroke?: string; strokeWidth: number }) => (
  <Icon size={size} stroke={stroke} strokeWidth={strokeWidth}>
    <circle cx="12" cy="12" r="9" />
    <path d="M8 12.5l2.5 2.5L16 9.5" />
  </Icon>
);

export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label="Back to the approval list"
      className="inline-flex h-11 min-w-11 items-center gap-1 rounded-lg border-0 bg-transparent pr-3 pl-1.5 text-[15px] text-ink"
    >
      <Icon size={20} strokeWidth={1.5}>
        <path d="M15 6l-6 6 6 6" />
      </Icon>
      Approvals
    </button>
  );
}

export function Logo() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-6 flex-none items-center justify-center rounded-md bg-ink"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 22h14" />
        <path d="M19.27 13.73A2.5 2.5 0 0 0 17.5 13h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1.5c0-.66-.26-1.3-.73-1.77Z" />
        <path d="M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-3-3c-1.66 0-3 1-3 3s1 2 1 3.5V13" />
      </svg>
    </span>
  );
}
