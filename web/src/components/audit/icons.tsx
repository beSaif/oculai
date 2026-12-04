import type { ReactNode } from "react";
import type { AuditType } from "@/data/audit";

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

export const Download = (p: P) => (
  <Svg {...p}>
    <path d="M12 4v12" />
    <path d="m7 11 5 5 5-5" />
    <path d="M4 20h16" />
  </Svg>
);

export const SignedDoc = (p: P) => (
  <Svg {...p}>
    <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8Z" />
    <path d="M14 3v5h5" />
    <path d="m9 15 2 2 4-4" />
  </Svg>
);

export const Lock = (p: P) => (
  <Svg {...p}>
    <rect x="5" y="11" width="14" height="10" rx="1" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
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

export const Chevron = (p: P) => (
  <Svg {...p}>
    <path d="m6 9 6 6 6-6" />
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

export const Close = (p: P) => (
  <Svg {...p}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </Svg>
);

export const DbOff = (p: P) => (
  <Svg {...p}>
    <ellipse cx="12" cy="5" rx="8" ry="3" />
    <path d="M4 5v6c0 1.66 3.58 3 8 3" />
    <path d="M4 11v6c0 1.66 3.58 3 8 3" />
    <path d="M20 5v5" />
    <path d="m16 16 5 5" />
    <path d="m21 16-5 5" />
  </Svg>
);

export const Retry = (p: P) => (
  <Svg {...p}>
    <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
    <path d="M21 3v5h-5" />
    <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" />
    <path d="M3 21v-5h5" />
  </Svg>
);

/** 14px icon per event type, as in the design's event rows. */
export function TypeIcon({ type }: { type: AuditType }) {
  switch (type) {
    case "ingested":
      return <Download size={14} />;
    case "decided":
      return (
        <Svg size={14}>
          <rect x="5" y="5" width="14" height="14" rx="1" />
          <path d="M9 9h6v6H9z" />
          <path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" />
        </Svg>
      );
    case "released":
      return <Check size={14} />;
    case "blocked":
      return (
        <Svg size={14}>
          <circle cx="12" cy="12" r="9" />
          <path d="m5.7 5.7 12.6 12.6" />
        </Svg>
      );
    case "override":
      return (
        <Svg size={14}>
          <path d="M9 14 4 9l5-5" />
          <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
        </Svg>
      );
    case "settings":
      return (
        <Svg size={14}>
          <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
          <circle cx="16" cy="6" r="2" />
          <circle cx="10" cy="12" r="2" />
          <circle cx="18" cy="18" r="2" />
        </Svg>
      );
    case "bank":
      return (
        <Svg size={14}>
          <path d="M3 10h18" />
          <path d="m12 3 9 5H3l9-5Z" />
          <path d="M5 10v8M10 10v8M14 10v8M19 10v8" />
          <path d="M3 21h18" />
        </Svg>
      );
  }
}
