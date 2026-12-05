import type { SettingKey, SettingsValues } from "@/data/settings";
import { parseNum } from "./ui";

export type SettingsErrors = Record<"threshold" | "poTol" | "autoMax" | "approveAbove" | "dbPath" | "payCoolDays", boolean>;

/** Validation, as in the design: which fields would block a save. */
export function validate(v: SettingsValues): SettingsErrors {
  const thr = parseNum(v.threshold);
  const tol = parseNum(v.poTol);
  const am = parseNum(v.autoMax);
  const ap = parseNum(v.approveAbove);
  return {
    threshold: !(thr >= 0.5 && thr <= 0.99),
    poTol: v.chkPo && !(tol >= 0 && tol <= 50),
    autoMax: v.autoRelease && !(am > 0 && (isNaN(ap) || am < ap)),
    approveAbove: !(ap > 0),
    dbPath: !String(v.dbPath).trim(),
    payCoolDays: !/^\d{1,2}$/.test(v.payCoolDays.trim()) || parseNum(v.payCoolDays) > 30,
  };
}

/** Keys whose value differs from the saved baseline. */
export function changedKeys(v: SettingsValues, b: SettingsValues): SettingKey[] {
  return (Object.keys(v) as SettingKey[]).filter((k) => JSON.stringify(v[k]) !== JSON.stringify(b[k]));
}
