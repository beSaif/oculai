import type { CSSProperties, ReactNode } from "react";

/** Button styles of the design (`.bp`, `.bd`, `.bs` hover rules). */
export const BP = "hover:!border-[#2a2a2a] hover:!bg-[#2a2a2a] active:!bg-black";
export const BD = "hover:!border-[#912018] hover:!bg-[#912018]";
export const BS = "hover:!border-[#525252] hover:!bg-hover";
/** `.vl`: a link that keeps the text colour. */
export const VL = "text-inherit no-underline hover:underline hover:decoration-ink";

/** Keyframes the design uses that are not in globals.css (stamp, rise, pulse). */
export const RISE = "animate-[inv-rise_220ms_cubic-bezier(0.22,1,0.36,1)_both] motion-reduce:animate-none";
export const STAMP = "animate-[inv-stamp-in_360ms_cubic-bezier(0.22,1,0.36,1)_both] motion-reduce:animate-none";
export const PULSE = "animate-[inv-pulse_1.4s_ease-in-out_infinite] motion-reduce:animate-none";

export function Keyframes() {
  return (
    <style>{`@keyframes inv-stamp-in{from{opacity:0;transform:rotate(-6deg) scale(1.25)}to{opacity:0.92;transform:rotate(-6deg) scale(1)}}@keyframes inv-rise{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}@keyframes inv-pulse{0%,100%{opacity:1}50%{opacity:0.55}}`}</style>
  );
}

export function Svg({
  size = 16,
  stroke = "currentColor",
  join = true,
  style,
  label,
  children,
}: {
  size?: number;
  stroke?: string;
  /** stroke-linejoin="round" (some design icons leave it out). */
  join?: boolean;
  style?: CSSProperties;
  /** When set the icon is announced (role="img"), else it is hidden. */
  label?: string;
  children: ReactNode;
}) {
  return (
    <svg
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={stroke}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin={join ? "round" : undefined}
      style={style}
    >
      {children}
    </svg>
  );
}

export const ChevLeft = () => (
  <Svg>
    <path d="m15 18-6-6 6-6" />
  </Svg>
);
export const ChevRight = () => (
  <Svg>
    <path d="m9 18 6-6-6-6" />
  </Svg>
);
export const ArrowRight = ({ size = 18 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </Svg>
);
export const Check = ({
  size = 18,
  stroke = "currentColor",
  style,
  label,
}: {
  size?: number;
  stroke?: string;
  style?: CSSProperties;
  label?: string;
}) => (
  <Svg size={size} stroke={stroke} style={style} label={label}>
    <path d="M20 6 9 17l-5-5" />
  </Svg>
);
export const Ban = ({ size = 18 }: { size?: number }) => (
  <Svg size={size} join={false}>
    <circle cx="12" cy="12" r="9" />
    <path d="m5.7 18.3 12.6-12.6" />
  </Svg>
);

export const Pencil = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
  </Svg>
);
