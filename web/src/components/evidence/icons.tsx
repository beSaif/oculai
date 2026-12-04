export function Cross() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#b42318" strokeWidth="1.5" strokeLinecap="round" className="flex-none">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export function Check() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#166534" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="flex-none">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export function RedTag({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-stop-bg px-2 py-0.5 text-xs leading-4 font-medium whitespace-nowrap text-stop">
      {children}
    </span>
  );
}

export const TH = "px-3 py-2 text-xs leading-4 font-medium whitespace-nowrap text-muted border-b border-line";
export const TD = "px-3 py-2.5 align-top text-[13px] leading-[18px] text-body border-b border-[rgba(23,23,23,0.06)]";
export const CARD = "rounded-lg border border-line bg-white px-5";
export const H2 = "m-0 text-base leading-6 font-medium text-ink";
