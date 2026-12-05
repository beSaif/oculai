import { useMemo } from "react";
import { RULE_CHECKS, type SettingKey, type SettingsValues } from "@/data/settings";
import { FX_EUR_CHF } from "@/lib/constants";
import { docsOf, viewOf, type DataSource } from "@/lib/dataset";
import { useT, type T } from "@/lib/i18n";
import { useDataset, useRows } from "@/lib/dataset-store";
import { fmt } from "@/lib/format";
import type { SettingsErrors } from "./model";
import { SELECT, SR, Switch, fmtN, numInputClass, parseNum } from "./ui";

export interface SectionProps {
  v: SettingsValues;
  set: <K extends SettingKey>(k: K, val: SettingsValues[K]) => void;
  err: SettingsErrors;
}

const ROW_DIVIDER = "border-t border-[rgba(23,23,23,0.10)]";
export const PAD = "px-6 py-5 max-[720px]:p-4";

/** "the 400 invoices of the train set": the data set the previews are counted on. */
const ofSet = (t: T, n: number, source: DataSource) =>
  source === "train"
    ? t("the {n} invoices of the train set", { n: fmtN(n, 0) })
    : t("the {n} invoices of the test set", { n: fmtN(n, 0) });

export function RulesSection({ v, set, err }: SectionProps) {
  const t = useT();
  const S = useDataset();
  const rows = useRows();
  const thr = parseNum(v.threshold);
  const am = parseNum(v.autoMax);
  // The real invoices carry no per-field confidence, so the threshold has no preview; the rest is counted on them.
  const autoCount = rows.filter((x) => x.decision === "pay" && !x.failed && x.chf < am).length;
  const ibanStops = useMemo(
    () =>
      docsOf(S.source).filter((rec) =>
        viewOf(rec, S.source, S.edits[rec.id]).failing.some((c) => c.key === "iban"),
      ).length,
    [S.source, S.edits],
  );

  return (
    <div className={`${PAD} flex flex-col gap-6`}>
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label htmlFor="thr" className="font-medium text-ink">
            {t("Confidence threshold")}
          </label>
          <span className="num text-xl leading-7 font-medium text-ink">{isNaN(thr) ? "—" : thr.toFixed(2)}</span>
        </div>
        <p className="mt-1 mb-3 max-w-[680px] text-body">
          {t(
            "Every field is read with a confidence score from 0 to 1. If a field the decision depends on (vendor, IBAN, total, due date, PO number) scores below this value, the invoice goes to Needs review and a person confirms that field. Higher means more invoices are checked by a person; lower means more get an automatic recommendation.",
          )}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <span className="num text-xs text-muted" aria-hidden="true">
            0.50
          </span>
          <input
            id="thr"
            type="range"
            min="0.5"
            max="0.99"
            step="0.01"
            value={v.threshold}
            onChange={(e) => set("threshold", e.target.value)}
            className="max-w-[480px] min-w-0 flex-[1_1_260px] accent-ink"
          />
          <span className="num text-xs text-muted" aria-hidden="true">
            0.99
          </span>
          <label htmlFor="thr-num" className={SR}>
            {t("Threshold value")}
          </label>
          <input
            id="thr-num"
            type="number"
            min="0.5"
            max="0.99"
            step="0.01"
            value={v.threshold}
            onChange={(e) => set("threshold", e.target.value)}
            className={`${numInputClass(err.threshold)} w-[84px]`}
          />
        </div>
        {err.threshold && <p className="mt-1.5 mb-0 text-[13px] text-stop">{t("Enter a value between 0.50 and 0.99.")}</p>}
      </div>

      <div>
        <h3 className="mt-0 mb-1 text-[15px] leading-[22px] font-medium text-ink">{t("Checks against company records")}</h3>
        <p className="mt-0 mb-2 text-muted">{t("A failed check turns the recommendation into Don’t pay and marks the field on the invoice.")}</p>
        {RULE_CHECKS.map(([k, title, desc]) => {
          const off = !v[k];
          return (
            <div key={k} className={`${ROW_DIVIDER} py-3.5`}>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div id={"lbl-" + k} className="font-medium text-ink">
                    {t(title)}
                  </div>
                  <div className="text-[13px] text-muted">{t(desc)}</div>
                </div>
                <Switch on={v[k]} onToggle={() => set(k, !v[k])} labelledBy={"lbl-" + k} />
              </div>
              {k === "chkIban" && off && (
                <p role="alert" className="mt-2.5 mb-0 flex items-start gap-2 bg-review-bg px-3 py-2 text-[13px] text-body">
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9a3412" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
                    <path d="M12 9v4" />
                    <path d="M12 17h.01" />
                    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
                  </svg>
                  <span>
                    {t("This is the main protection against changed bank details. It stops {n} of {set}.", {
                      n: fmtN(ibanStops, 0),
                      set: ofSet(t, rows.length, S.source),
                    })}
                  </span>
                </p>
              )}
              {k === "chkPo" && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <label htmlFor="po-tol" className="text-[13px] text-body">
                    {t("Allowed difference above the PO")}
                  </label>
                  <span className="inline-flex items-center gap-1.5">
                    <input
                      id="po-tol"
                      type="text"
                      inputMode="decimal"
                      value={v.poTol}
                      onChange={(e) => set("poTol", e.target.value)}
                      aria-invalid={err.poTol}
                      className={`${numInputClass(err.poTol)} w-[72px]`}
                    />
                    <span className="text-body">%</span>
                  </span>
                  {err.poTol && <span className="text-[13px] text-stop">{t("Enter 0 to 50.")}</span>}
                </div>
              )}
              {k === "chkTotals" && (
                <div className="mt-2.5 flex items-center gap-3">
                  <Switch on={v.round5} onToggle={() => set("round5", !v.round5)} labelledBy="round-lbl" />
                  <span id="round-lbl" className="text-[13px] text-body">
                    {t("Accept rounding to 5 Rappen (CHF 0.05) as a match")}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className={`${ROW_DIVIDER} pt-4`}>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div id="auto-lbl" className="font-medium text-ink">
              {t("Auto-release when all checks pass and amount below CHF {amount}", { amount: isNaN(am) ? "—" : fmtN(am, 0) })}
            </div>
            <div className="text-[13px] text-muted">
              {t(
                "Off: every invoice waits for a person. On: invoices with Pay, every check passed and every field above the threshold are released without a click and stamped “Auto-released”.",
              )}
            </div>
          </div>
          <Switch on={v.autoRelease} onToggle={() => set("autoRelease", !v.autoRelease)} labelledBy="auto-lbl" />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <label htmlFor="auto-max" className="text-[13px] text-body">
            {t("Limit")}
          </label>
          <span className="text-body">CHF</span>
          <input
            id="auto-max"
            type="text"
            inputMode="decimal"
            value={v.autoMax}
            onChange={(e) => set("autoMax", e.target.value)}
            aria-invalid={err.autoMax}
            className={`${numInputClass(err.autoMax)} w-[120px]`}
          />
          <span className="num text-[13px] text-muted">
            {v.autoRelease && !isNaN(am)
              ? t("{n} of {set} would be released automatically.", { n: fmtN(autoCount, 0), set: ofSet(t, rows.length, S.source) })
              : t("Off")}
          </span>
          {err.autoMax && <span className="text-[13px] text-stop">{t("Enter an amount above 0, below the approval limit.")}</span>}
        </div>
      </div>
    </div>
  );
}

export function ApprovalsSection({ v, set, err }: SectionProps) {
  const t = useT();
  const { source } = useDataset();
  const rows = useRows();
  const ap = parseNum(v.approveAbove);
  const apText = isNaN(ap) ? "—" : "CHF " + fmtN(ap, 0);
  const overAp = rows.filter((x) => x.chf > ap).sort((a, b) => b.chf - a.chf);
  const top = overAp.slice(0, 3).map((x) => x.vendor + " " + x.cur + " " + fmt(x.total));
  const impactVars = { n: fmtN(overAp.length, 0), set: ofSet(t, rows.length, source), amount: apText, top: top.join(", ") };
  const impact = isNaN(ap)
    ? ""
    : (top.length
        ? t("{n} of {set} are above {amount}, the largest {top}.", impactVars)
        : t("{n} of {set} are above {amount}.", impactVars)) +
      " " +
      t("EUR converted at {fx}.", { fx: FX_EUR_CHF });

  return (
    <div className={`${PAD} flex flex-col gap-0`}>
      <div className="pb-4">
        <div className="font-medium text-ink">{t("Large amounts")}</div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label htmlFor="appr-amt" className="text-body">
            {t("Amounts above CHF")}
          </label>
          <input
            id="appr-amt"
            type="text"
            inputMode="decimal"
            value={v.approveAbove}
            onChange={(e) => set("approveAbove", e.target.value)}
            aria-invalid={err.approveAbove}
            className={`${numInputClass(err.approveAbove)} w-[120px]`}
          />
          <label htmlFor="appr-who" className="text-body">
            {t("need")}
          </label>
          <select
            id="appr-who"
            value={v.approver}
            onChange={(e) => set("approver", e.target.value as SettingsValues["approver"])}
            className={SELECT}
          >
            <option value="lead">{t("AP lead")}</option>
            <option value="two">{t("AP lead and Admin")}</option>
          </select>
        </div>
        <p className="num mt-2 mb-0 text-[13px] text-muted">{impact}</p>
        {err.approveAbove && <p className="mt-1.5 mb-0 text-[13px] text-stop">{t("Enter an amount above 0.")}</p>}
      </div>
      <div className={`${ROW_DIVIDER} flex items-start justify-between gap-4 py-4`}>
        <div className="min-w-0">
          <div id="ovr-lbl" className="font-medium text-ink">
            {t("Overrides always require a reason")}
          </div>
          <div className="text-[13px] text-muted">
            {t("When someone pays an invoice marked Don’t pay, or blocks one marked Pay, they write why. The reason goes into the audit log.")}
          </div>
          <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-muted">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="11" width="16" height="10" rx="1" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
            {t("Locked on: needed for a complete audit trail")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked="true"
          aria-labelledby="ovr-lbl"
          disabled
          className="flex h-6 w-11 flex-none cursor-not-allowed justify-end rounded-lg border-0 bg-ink p-0.5"
        >
          <span className="h-5 w-5 rounded-[10px] bg-white" />
        </button>
      </div>
      <div className={`${ROW_DIVIDER} flex items-start justify-between gap-4 py-4`}>
        <div className="min-w-0">
          <div id="lead-lbl" className="font-medium text-ink">
            {t("Only an AP lead can pay a Don’t pay invoice")}
          </div>
          <div className="text-[13px] text-muted">
            {t("AP clerks can block or send to the AP lead, but can’t override a failed check themselves.")}
          </div>
        </div>
        <Switch on={v.leadOnly} onToggle={() => set("leadOnly", !v.leadOnly)} labelledBy="lead-lbl" />
      </div>
      <div className={`${ROW_DIVIDER} flex items-start justify-between gap-4 pt-4`}>
        <div className="min-w-0">
          <div id="notify-lbl" className="font-medium text-ink">
            {t("Email the AP lead when an invoice is blocked")}
          </div>
          <div className="text-[13px] text-muted">
            {t("Sent through your own mail server, with a link to the invoice. No invoice data in the email body.")}
          </div>
        </div>
        <Switch on={v.notifyLead} onToggle={() => set("notifyLead", !v.notifyLead)} labelledBy="notify-lbl" />
      </div>
    </div>
  );
}
