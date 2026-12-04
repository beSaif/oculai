"use client";

import type { FormEvent } from "react";
import { chf } from "@/lib/format";
import type { Ctx } from "./derive";
import { money } from "./logic";
import { actions } from "./store";
import { BD, BP, BS, RISE, Svg } from "./ui";

/** "Release / Block against the recommendation?": asks for a reason before an override. */
export function OverrideDialog({ c }: { c: Ctx }) {
  const { inv, S, tone, ed, conf } = c;
  const ov = S.ov && S.ov.id === inv.id ? S.ov : null;
  if (!ov) return null;

  const release = ov.action === "released";
  const leadAny = chf(inv) > 10000;
  const lead = release && leadAny;
  const len = ov.reason.trim().length;
  const red = ov.action === "blocked" && !leadAny;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    actions.submitOv(inv);
  };

  return (
    <div
      onKeyDown={(e) => {
        if (e.key === "Escape") actions.closeOv();
      }}
      className="fixed inset-0 z-50 box-border flex items-center justify-center bg-[rgba(23,23,23,0.48)] p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ov-h"
        className={`box-border max-h-[calc(100vh-32px)] w-full max-w-[520px] overflow-auto bg-white p-6 shadow-[0_24px_64px_rgba(23,23,23,0.24)] ${RISE}`}
      >
        <h2 id="ov-h" className="m-0 text-[18px] leading-[26px] font-medium text-ink">
          {release ? "Release payment against the recommendation?" : "Block against the recommendation?"}
        </h2>
        <p className="mt-2 mb-0 text-[14px] leading-[21px] text-body">
          {release
            ? `You are about to release ${money(inv, c.total)} to ${inv.vendor}.`
            : `You are about to block ${money(inv, c.total)} from ${inv.vendor}. The supplier will not be paid until someone reopens it.`}
        </p>
        <div className="mt-3 px-3 py-2.5 text-[13px] leading-5 text-ink" style={{ background: tone.bg }}>
          <span className="font-medium">Recommendation: {tone.word}.</span>{" "}
          {ed === "review" && !conf ? "Two fields were read below 0.85 and nobody has confirmed them." : inv.reason}
        </div>
        {leadAny && (
          <div className="mt-3 flex items-start gap-2.5 bg-review-bg px-3 py-2.5 text-[13px] leading-5 text-review">
            <Svg size={18} style={{ flex: "none", marginTop: 1 }}>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </Svg>
            <span>
              <span className="font-semibold">Needs AP lead approval.</span>{" "}
              {lead
                ? "Amounts above CHF 10'000 need M. Steiner (AP lead) to approve an override before payment. Your reason goes with the request."
                : "Amounts above CHF 10'000 need M. Steiner (AP lead) to sign off overrides. Your reason goes with the request."}
            </span>
          </div>
        )}
        <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-1.5">
          <label htmlFor="ov-reason" className="text-[13px] font-medium text-ink">
            Why are you going against it? <span className="font-normal text-muted">Required</span>
          </label>
          <textarea
            id="ov-reason"
            rows={4}
            autoFocus
            value={ov.reason}
            onChange={(e) => actions.setOvReason(e.target.value)}
            aria-invalid={!!ov.err}
            aria-describedby="ov-help"
            placeholder={
              release
                ? "e.g. Called Claire Lemaire on the number on file; she confirmed the new bank account in writing."
                : "e.g. Supplier asked us to hold this invoice until the delivery is complete."
            }
            className={`box-border w-full resize-y rounded-none border bg-white px-3 py-2.5 text-[14px] leading-5 text-ink ${ov.err ? "border-[#b42318]" : "border-line-strong"}`}
          />
          <div id="ov-help" className="flex justify-between gap-3 text-[12px] leading-4 text-muted">
            <span>Saved in the audit log with your name. At least 10 characters.</span>
            <span className="num">{len} / 10 minimum</span>
          </div>
          {ov.err && (
            <div role="alert" className="flex items-center gap-1.5 text-[13px] leading-5 text-[#b42318]">
              <Svg join={false}>
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7.5v5.5" />
                <path d="M12 16.5h.01" />
              </Svg>
              {ov.err}
            </div>
          )}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={actions.closeOv}
              className={`min-h-11 rounded-lg border border-line-strong bg-white px-5 text-[14px] font-medium text-body ${BS}`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`min-h-11 rounded-lg border px-5 text-[14px] font-medium text-white ${red ? `border-[#b42318] bg-[#b42318] ${BD}` : `border-ink bg-ink ${BP}`}`}
            >
              {leadAny ? "Send to AP lead" : release ? "Release payment anyway" : "Block anyway"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
