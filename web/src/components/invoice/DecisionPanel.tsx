"use client";

import { dayMonth, days } from "@/lib/format";
import type { Ctx } from "./derive";
import { money } from "./logic";
import { actions } from "./store";
import { ConfidenceBlock } from "./Confidence";
import { ArrowRight, Ban, BD, BP, Check, PULSE, RISE } from "./ui";

const CARD = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-5 py-4";
const H2 = "m-0 text-[15px] leading-6 font-medium text-ink";
const MAIN = "box-border inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-5 text-[14px] font-medium";
const QUIET =
  "min-h-9 border-0 bg-transparent p-0 text-[13px] font-medium text-muted underline decoration-[rgba(23,23,23,0.25)] underline-offset-[3px] hover:text-ink";

/** The recommendation and the one action that follows from it. Sits after the checks. */
export function DecisionPanel({ c, onSelect }: { c: Ctx; onSelect: (id: string) => void }) {
  const { inv, S, tone, outcome, dc } = c;
  const id = inv.id;

  if (c.isLoading) {
    return (
      <section aria-busy="true" className={`${CARD} flex flex-col gap-3`}>
        <h2 className={H2}>Recommendation</h2>
        <span className={`h-7 w-[40%] bg-hover ${PULSE}`} />
        <span className={`h-11 w-full rounded-lg bg-hover ${PULSE}`} />
      </section>
    );
  }

  const dueDays = days(c.dueIso);
  const dueRel =
    dueDays < 0 ? `${-dueDays} ${dueDays === -1 ? "day" : "days"} overdue` : dueDays === 0 ? "today" : dueDays === 1 ? "tomorrow" : `in ${dueDays} days`;

  /* ---------- Decided ---------- */
  if (dc) {
    const who = dc.by === "Saif K." ? "you" : dc.by;
    const when = dc.hist ? `${dc.day}, ${dc.t}` : dc.t;
    const [word, ink, sub] =
      dc.action === "released"
        ? ["Released", "#166534", `by ${who} at ${when} · in the 5 Dec run`]
        : dc.action === "lead"
          ? ["With AP lead", "#171717", `sent at ${when} · waiting for approval`]
          : dc.action === "offset"
            ? ["Offset booked", "#6b21a8", `by ${who} at ${when} · set against ${c.ev.offset[0]?.number ?? "the next invoice"}`]
          : ["Blocked", "#b42318", `by ${who} at ${when} · AP lead notified`];
    const canUndo = !!(S.undo && S.undo.id === id);
    const next = c.nextOpen;
    return (
      <section aria-labelledby="dec-h" className={CARD}>
        <h2 id="dec-h" className={H2}>
          Decision
        </h2>
        <div role="status" className={`mt-2 ${RISE}`}>
          <div className="text-[22px] leading-8 font-medium" style={{ color: ink }}>
            {word}
          </div>
          <div className="text-[13px] leading-5 text-muted">{sub}</div>
          {dc.reason && <div className="mt-1 text-[13px] leading-5 text-body">“{dc.reason}”</div>}
        </div>
        {next && (
          <button className={`${MAIN} mt-4 border border-ink bg-ink text-white ${BP}`} onClick={() => onSelect(next.id)}>
            Next: {next.vendor}
            <ArrowRight size={16} />
          </button>
        )}
        <div className="mt-2 flex justify-center">
          {canUndo ? (
            <button className={QUIET} onClick={() => actions.undoDec(id)}>
              Undo · {S.undo ? S.undo.left : 0} s
            </button>
          ) : (
            <button className={QUIET} onClick={() => actions.reopen(id)}>
              Reopen
            </button>
          )}
        </div>
      </section>
    );
  }

  /* ---------- Open: the decision card (#5) ---------- */
  const { ev } = c;
  const word = tone.word;
  const firstLow = ev.low[0];
  const failing = c.checks.some((x) => x.st === "fail");
  const offTo = ev.offset[0];

  let main: { label: string; cls: string; icon: React.ReactNode; on: () => void };
  let alt: { label: string; on: () => void } | null;
  const dark = `border border-ink bg-ink text-white ${BP}`;
  if (outcome === "credit") {
    main = {
      label: offTo ? `Offset against ${offTo.number}` : "Book as credit",
      cls: `border border-[#6b21a8] bg-[#6b21a8] text-white hover:!bg-[#581c87]`,
      icon: <ArrowRight size={16} />,
      on: () => actions.decide(inv, "offset", false),
    };
    alt = { label: "Block instead", on: () => actions.openOv(id, "blocked") };
  } else if (outcome === "pay" || outcome === "fixed") {
    main = { label: "Release payment", cls: dark, icon: <ArrowRight size={16} />, on: () => actions.decide(inv, "released", false) };
    alt = { label: "Block instead", on: () => actions.openOv(id, "blocked") };
  } else if (ev.ibanFix && ev.focus === "iban") {
    main = { label: "Use the fixed IBAN", cls: dark, icon: <Check size={16} />, on: () => actions.acceptIbanFix(inv) };
    alt = { label: "Block & flag", on: () => actions.decide(inv, "blocked", false) };
  } else if (!failing && firstLow) {
    main = {
      label: ev.low.length === 1 ? `Check the ${firstLow.label.toLowerCase()}` : `Check ${ev.low.length} fields`,
      cls: dark,
      icon: <Check size={16} />,
      on: () => actions.startField(id, firstLow.k, firstLow.v),
    };
    alt = { label: "Release anyway", on: () => actions.openOv(id, "released") };
  } else {
    main = { label: "Block & flag", cls: `border border-[#b42318] bg-[#b42318] text-white ${BD}`, icon: <Ban size={16} />, on: () => actions.decide(inv, "blocked", false) };
    alt = { label: "Release anyway", on: () => actions.openOv(id, "released") };
  }
  const changed = ev.fields.filter((f) => f.human);

  return (
    <section aria-labelledby="dec-h" className={`${CARD} flex flex-col gap-3`}>
      <div className="min-w-0">
        <h2 id="dec-h" className="m-0 text-[12px] leading-4 font-medium tracking-[0.04em] text-muted uppercase">
          Recommendation
        </h2>
        <div key={outcome} className={`mt-1 text-[26px] leading-8 font-semibold tracking-[-0.01em] ${RISE}`} style={{ color: tone.ink }}>
          {word}
        </div>
        <div className="num mt-0.5 flex flex-wrap gap-x-2 text-[13px] leading-5 text-muted">
          <span className="font-medium whitespace-nowrap text-ink">{money(inv, c.total)}</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">
            due {dayMonth(c.dueIso)}, <span className={dueDays <= 1 && outcome !== "credit" ? "text-[#b42318]" : ""}>{dueRel}</span>
          </span>
        </div>
      </div>

      <p className="m-0 text-[14px] leading-[21px] text-body">
        {ev.reason}{" "}
        {ev.focus && (
          <button onClick={() => actions.pick(ev.focus!)} className="border-0 bg-transparent p-0 text-[13px] font-medium text-ink underline underline-offset-[3px]">
            Show me
          </button>
        )}
      </p>

      {outcome === "fixed" && changed.length > 0 && (
        <ul className="m-0 list-none rounded-lg border border-[#bfdbfe] bg-[#eff6ff] px-3 py-2 text-[12px] leading-[18px] text-[#1e3a8a]">
          {changed.map((f) => (
            <li key={f.k} className="[overflow-wrap:anywhere]">
              <span className="font-medium">{f.label}</span>{" "}
              {f.edit?.kind === "confirm" ? (
                <>checked as read</>
              ) : (
                <>
                  <span className="font-mono line-through opacity-60">{f.read}</span> → <span className="font-mono">{f.v}</span>
                </>
              )}
              <span className="text-[#3b5bab]"> · {f.edit?.by}, {f.edit?.t}</span>
            </li>
          ))}
        </ul>
      )}

      {outcome === "credit" && (
        <div className="rounded-lg border border-[#e9d5ff] bg-[#faf5ff] px-3 py-2.5 text-[13px] leading-5 text-[#3b0764]">
          {offTo ? (
            <>
              <div className="flex justify-between gap-3">
                <span>
                  Open invoice <span className="font-mono text-[12px]">{offTo.number}</span>
                </span>
                <span className="num">{money(offTo, offTo.total)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span>This credit note</span>
                <span className="num">{money(inv, c.total)}</span>
              </div>
              <div className="mt-1 flex justify-between gap-3 border-t border-[#e9d5ff] pt-1 font-medium">
                <span>Left to pay {inv.vendor}</span>
                <span className="num">{money(inv, offTo.total + c.total)}</span>
              </div>
            </>
          ) : (
            <>No open invoice from {inv.vendor}. Keep it as a credit for the next one.</>
          )}
        </div>
      )}

      <ConfidenceBlock risk={ev.risk} cur={inv.cur} mode={S.gauge} />

      <div>
        <button className={`${MAIN} ${main.cls}`} onClick={main.on}>
          {main.icon}
          {main.label}
        </button>
        {alt && (
          <div className="mt-2 flex justify-center">
            <button className={QUIET} onClick={alt.on}>
              {alt.label}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
