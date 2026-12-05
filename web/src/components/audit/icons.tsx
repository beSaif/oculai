import type { ReactNode } from "react";
import type { AuditKind } from "./model";

type P = { size?: number; stroke?: string; strokeWidth?: number; className?: string; style?: React.CSSProperties };

function Svg({ size = 16, stroke = "currentColor", strokeWidth = 1.5, className, style, children }: P & { children: ReactNode }) {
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
      className={className}
      style={style}
    >
      {children}
    </svg>
  );
}

export const Clock = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Svg>
);

export const EmptyDoc = (p: P) => (
  <Svg {...p}>
    <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8Z" />
    <path d="M14 3v5h5" />
    <path d="M9 13h6" />
    <path d="M9 17h4" />
  </Svg>
);

export const ChevronRight = (p: P) => (
  <Svg {...p}>
    <path d="m9 6 6 6-6 6" />
  </Svg>
);

export const Check = (p: P) => (
  <Svg {...p}>
    <path d="M20 6 9 17l-5-5" />
  </Svg>
);

/** 14px icon per kind of event, as in the design's event rows. */
export function KindIcon({ kind }: { kind: AuditKind }) {
  switch (kind) {
    case "released":
      return <Check size={14} />;
    case "blocked":
      return (
        <Svg size={14}>
          <circle cx="12" cy="12" r="9" />
          <path d="m5.7 5.7 12.6 12.6" />
        </Svg>
      );
    case "reopened":
      return (
        <Svg size={14}>
          <path d="M9 14 4 9l5-5" />
          <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
        </Svg>
      );
    case "uploaded":
      return (
        <Svg size={14}>
          <path d="M12 16V4" />
          <path d="m7 9 5-5 5 5" />
          <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
        </Svg>
      );
    case "corrected":
      return (
        <Svg size={14}>
          <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
          <path d="m13.5 6.5 4 4" />
        </Svg>
      );
    case "settings":
      return (
        <Svg size={14}>
          <path d="M4 6h10" />
          <path d="M18 6h2" />
          <circle cx="16" cy="6" r="2" />
          <path d="M4 12h2" />
          <path d="M10 12h10" />
          <circle cx="8" cy="12" r="2" />
          <path d="M4 18h10" />
          <path d="M18 18h2" />
          <circle cx="16" cy="18" r="2" />
        </Svg>
      );
  }
}
