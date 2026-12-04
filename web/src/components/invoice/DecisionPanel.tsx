"use client";

import type { FormEvent } from "react";
import { ISSUE_TEXT } from "@/data/inbox";
import { dayMonth, days } from "@/lib/format";
import type { Ctx } from "./derive";
import { money } from "./logic";
import { actions } from "./store";
import { ArrowRight, Ban, BD, BP, Check, PULSE, RISE } from "./ui";

const CARD = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-5 py-4";
const H2 = "m-0 text-[15px] leading-6 font-medium text-ink";
const MAIN = "box-border inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-5 text-[14px] font-medium";
const QUIET =
  "min-h-9 border-0 bg-transparent p-0 text-[13px] font-medium text-muted underline decoration-[rgba(23,23,23,0.25)] underline-offset-[3px] hover:text-ink";

/** The recommendation and the one action that follows from it. Sits after the checks. */
export function DecisionPanel({ c, onSelect }: { c: Ctx; onSelect: (id: string) => void }) {
  const { inv, S, tone, ed, dc } = c;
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
  const editing = S.editing === id;

  /* ---------- Decided ---------- */
  if (dc) {
    const who = dc.by === "Saif K." ? "you" : dc.by;
    const when = dc.hist ? `${dc.day}, ${dc.t}` : dc.t;
    const [word, ink, sub] =
      dc.action === "released"
        ? ["Released", "#166534", `by ${who} at ${when} · in the 5 Dec run`]
        : dc.action === "lead"
          ? ["With AP lead", "#171717", `sent at ${when} · waiting for approval`]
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

  /* ---------- Open ---------- */
  const word = ed === "pay" ? "Pay" : ed === "not_pay" ? "Don't pay" : "Needs review";
  const note = inv.failed ? ISSUE_TEXT[inv.failed] : ed === "review" ? "Two fields read below 0.85" : "All checks pass";

  let main: { label: string; cls: string; icon: React.ReactNode; on: () => void };
  let alt: { label: string; on: () => void };
  if (ed === "not_pay") {
    main = { label: "Block & flag", cls: `border border-[#b42318] bg-[#b42318] text-white ${BD}`, icon: <Ban size={16} />, on: () => actions.decide(inv, "blocked", false) };
    alt = { label: "Release anyway", on: () => actions.openOv(id, "released") };
  } else if (ed === "pay") {
    main = { label: "Release payment", cls: `border border-ink bg-ink text-white ${BP}`, icon: <ArrowRight size={16} />, on: () => actions.decide(inv, "released", false) };
    alt = { label: "Block instead", on: () => actions.openOv(id, "blocked") };
  } else {
    main = { label: "Confirm fields", cls: `border border-ink bg-ink text-white ${BP}`, icon: <Check size={16} />, on: () => actions.startEdit(inv) };
    alt = { label: "Release without confirming", on: () => actions.openOv(id, "released") };
  }

  const onSave = (e: FormEvent) => {
    e.preventDefault();
    actions.saveEdit(inv);
  };
  const input =
    "box-border h-10 w-full rounded-lg border border-line-strong bg-white px-3 text-[14px] text-ink [font-variant-numeric:tabular-nums]";

  return (
    <section aria-labelledby="dec-h" className={CARD}>
      <h2 id="dec-h" className={H2}>
        Recommendation
      </h2>

      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <div className="text-[22px] leading-8 font-medium" style={{ color: tone.ink }}>
            {word}
          </div>
          <div className={`text-[13px] leading-5 ${inv.failed ? "text-[#b42318]" : ed === "review" ? "text-[#9a3412]" : "text-muted"}`}>{note}</div>
        </div>
        <div className="text-right">
          <div className="num text-[17px] leading-6 font-medium whitespace-nowrap text-ink">{money(inv, c.total)}</div>
          <div className="num text-[13px] leading-5 whitespace-nowrap text-muted">
            due {dayMonth(c.dueIso)} · <span className={dueDays <= 1 ? "text-[#b42318]" : ""}>{dueRel}</span>
          </div>
        </div>
      </div>

      {editing ? (
        <form onSubmit={onSave} aria-label="Confirm low-confidence fields" className="mt-4 flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="ed-total" className="text-[12px] text-body">
                Total (CHF) <span className="text-[#9a3412]">0.71</span>
              </label>
              <input id="ed-total" inputMode="decimal" value={S.edit.total} onChange={(e) => actions.setEdit({ total: e.target.value })} className={input} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="ed-due" className="text-[12px] text-body">
                Due date <span className="text-[#9a3412]">0.78</span>
              </label>
              <input id="ed-due" value={S.edit.due} onChange={(e) => actions.setEdit({ due: e.target.value })} className={input} />
            </div>
          </div>
          {S.editErr && (
            <div role="alert" className="text-[13px] text-[#b42318]">
              {S.editErr}
            </div>
          )}
          <button type="submit" className={`${MAIN} border border-ink bg-ink text-white ${BP}`}>
            <Check size={16} />
            Confirm fields
          </button>
          <div className="flex justify-center">
            <button type="button" onClick={actions.cancelEdit} className={QUIET}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <button className={`${MAIN} mt-4 ${main.cls}`} onClick={main.on}>
            {main.icon}
            {main.label}
          </button>
          <div className="mt-2 flex justify-center">
            <button className={QUIET} onClick={alt.on}>
              {alt.label}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
