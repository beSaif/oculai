import Link from "next/link";
import type { ReactNode } from "react";

export type TagTone = "pay" | "review" | "neutral";

const TONE: Record<TagTone, string> = {
  pay: "text-pay bg-pay-bg",
  review: "text-review bg-review-bg",
  neutral: "text-muted bg-hover",
};

export function Tag({ tone, children }: { tone: TagTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs leading-4 font-medium whitespace-nowrap ${TONE[tone]}`}
    >
      {children}
    </span>
  );
}

interface DocCardProps {
  tag: string;
  tone: TagTone;
  conf: string;
  vendor: string;
  sub: string;
  amount: string;
  /** The card's evidence block (netting table, quote, PO bar, pages…). */
  children: ReactNode;
  does: string;
  outcome: string;
  link?: { href: string; label: string };
}

/** One example card of OtherDocs.dc.html. */
export function DocCard({ tag, tone, conf, vendor, sub, amount, children, does, outcome, link }: DocCardProps) {
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border border-line bg-white px-5 py-4">
      <div className="flex items-center justify-between gap-3">
        <Tag tone={tone}>{tag}</Tag>
        <span className="text-xs text-muted">
          type read at <span className="mono">{conf}</span>
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[15px] font-medium text-ink">{vendor}</div>
          <div className="text-[13px] text-muted">{sub}</div>
        </div>
        <div className="num text-base font-medium whitespace-nowrap text-ink">{amount}</div>
      </div>
      {children}
      <p className="m-0 text-[13px] leading-[19px] text-body">
        <b className="font-medium">What the system does.</b> {does}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(23,23,23,0.06)] pt-2.5">
        <span className="flex items-center gap-1.5 text-[13px] text-pay">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#166534" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6 9 17l-5-5" />
          </svg>
          {outcome}
        </span>
        {link && (
          <Link className="lnk text-[13px]" href={link.href}>
            {link.label}
          </Link>
        )}
      </div>
    </section>
  );
}
