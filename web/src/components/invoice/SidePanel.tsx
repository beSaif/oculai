"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { routes } from "@/lib/routes";
import type { Ctx } from "./derive";
import { Evidence } from "./Evidence";
import { forensics } from "./logic";
import { actions, type SideTab } from "./store";
import { Check, RISE, Svg } from "./ui";

const CARD = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-5 py-4";
const H2 = "m-0 text-[15px] leading-6 font-medium text-ink";
const PILL =
  "inline-flex min-h-9 items-center rounded-lg border border-[rgba(23,23,23,0.16)] bg-white px-3.5 text-[13px] font-medium text-ink no-underline";

/** Record and file checks in one card, switched by tabs. */
export function ChecksPanel({ c }: { c: Ctx }) {
  const { inv, S, isLoading } = c;
  const id = inv.id;
  const fx = forensics(inv);
  const fxBad = fx.filter((r) => !r.ok).length;
  const tabSel: SideTab = S.tabSel[id] || "record";
  const tabs: [SideTab, string, string, boolean][] = [
    ["record", "Record", isLoading ? "–" : `${c.nPass}/${c.checks.length}`, c.nFail > 0],
    ["file", "File", `${fx.length - fxBad}/${fx.length}`, fxBad > 0],
  ];

  return (
    <section aria-labelledby="chk-h" className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="chk-h" className={H2}>
          Checks
        </h2>
        <div role="tablist" aria-label="Check type" className="flex gap-0.5 rounded-lg border border-line-strong p-0.5">
          {tabs.map(([key, label, badge, bad]) => {
            const on = tabSel === key;
            return (
              <button
                key={key}
                role="tab"
                aria-selected={on}
                onClick={() => actions.setSideTab(id, key)}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border-0 px-3.5 text-[13px] font-medium ${on ? "bg-ink text-white" : "bg-transparent text-body"}`}
              >
                {label}
                <span className={`num text-[11px] ${bad ? (on ? "text-[#fecaca]" : "text-[#b42318]") : on ? "text-[#d4d4d4]" : "text-muted"}`}>
                  {badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {tabSel === "record" ? <RecordChecks c={c} /> : <FileChecks c={c} />}
    </section>
  );
}

const ICON: Record<"pass" | "fail" | "skip" | "wait" | "warn", ReactNode> = {
  warn: (
    <Svg size={18} stroke="#9a3412" join={false} label="Check">
      <path d="M12 7v6" />
      <path d="M12 17h.01" />
    </Svg>
  ),
  pass: <Check stroke="#166534" label="Pass" />,
  fail: (
    <Svg size={18} stroke="#b42318" join={false} label="Fail">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </Svg>
  ),
  skip: (
    <Svg size={18} stroke="#525252" join={false} label="Not run">
      <path d="M6 12h12" />
    </Svg>
  ),
  wait: (
    <Svg size={18} stroke="#525252" join={false} label="Waiting">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4l2.5 1.5" />
    </Svg>
  ),
};

const Chevron = () => (
  <span className="inline-flex flex-none text-muted transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none">
    <Svg size={16} join={false}>
      <path d="m6 9 6 6 6-6" />
    </Svg>
  </span>
);

/** One check. A failing check is a closed dropdown; its details open on click. */
function CheckRow({ st, label, more }: { st: keyof typeof ICON; label: string; more?: ReactNode }) {
  const name = (
    <>
      <span className="flex h-5 w-[18px] flex-none items-center">{ICON[st]}</span>
      <span className={`min-w-0 flex-1 text-[13px] leading-5 font-medium ${st === "fail" ? "text-[#b42318]" : st === "warn" ? "text-[#9a3412]" : "text-ink"}`}>{label}</span>
    </>
  );
  if (!more)
    return <li className="flex items-start gap-2.5 border-t border-[rgba(23,23,23,0.06)] py-2">{name}</li>;
  return (
    <li className="border-t border-[rgba(23,23,23,0.06)]">
      <details className="group">
        <summary className="-mx-2 flex cursor-pointer list-none items-center gap-2.5 rounded-md px-2 py-2 hover:bg-page [&::-webkit-details-marker]:hidden">
          {name}
          <span className="text-[12px] text-muted group-open:hidden">Details</span>
          <Chevron />
        </summary>
        <div className="pb-3 pl-[28px]">{more}</div>
      </details>
    </li>
  );
}

const DETAIL = "m-0 text-[12px] leading-[18px] [overflow-wrap:anywhere] text-body";

function RecordChecks({ c }: { c: Ctx }) {
  const { isLoading } = c;
  const firstFail = c.checks.findIndex((x) => x.st === "fail");
  return (
    <div role="tabpanel" aria-label="Record checks">
      <ul className="m-0 mt-3 list-none p-0">
        {c.checks.map((ch, i) => {
          const st = isLoading ? "wait" : ch.st;
          const more =
            st === "fail" ? (
              <>
                <p className={DETAIL}>{ch.detail}</p>
                {i === firstFail && <Evidence c={c} />}
              </>
            ) : undefined;
          return <CheckRow key={ch.key} st={st} label={ch.label} more={more} />;
        })}
        {firstFail === -1 && !isLoading && c.ev.low.length > 0 && (
          <CheckRow
            st="warn"
            label={`${c.ev.low.length === 1 ? "One field" : `${c.ev.low.length} fields`} read below 0.85`}
            more={<Evidence c={c} />}
          />
        )}
      </ul>
    </div>
  );
}

function FileChecks({ c }: { c: Ctx }) {
  const { inv, S } = c;
  const rows = forensics(inv);
  const wrongCount = Object.keys(S.wrong).length;
  const reported = !!S.wrong[inv.id];
  return (
    <div role="tabpanel" aria-label="File checks">
      <ul className="m-0 mt-3 list-none p-0">
        {rows.map((r) => (
          <CheckRow
            key={r.label}
            st={r.ok ? "pass" : "fail"}
            label={r.label}
            more={
              r.ok ? undefined : (
                <>
                  <p className={DETAIL}>{r.detail}</p>
                  {inv.id === "inv-008" && (
                    <Link className={`${PILL} mt-2`} href={routes.evidence(inv.id)}>
                      Open evidence
                    </Link>
                  )}
                </>
              )
            }
          />
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        {(inv.id === "inv-003" || inv.id === "inv-005") && (
          <Link className={PILL} href={routes.compare(inv.id)}>
            Compare side by side
          </Link>
        )}
      </div>
      <div className="mt-3 border-t border-[rgba(23,23,23,0.06)] pt-3">
        {!reported ? (
          <button
            onClick={() => actions.report(inv.id)}
            className="min-h-9 border-0 bg-transparent p-0 text-[13px] font-medium text-ink underline underline-offset-[3px]"
          >
            Report wrong result
          </button>
        ) : (
          <p className={`m-0 text-[13px] leading-[19px] text-pay ${RISE}`}>Logged as C-0{140 + wrongCount}.</p>
        )}
      </div>
    </div>
  );
}
