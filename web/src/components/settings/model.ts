import type { SettingKey, SettingsValues } from "@/data/settings";
import { parseNum } from "./ui";

export type SettingsErrors = Record<"autoMax" | "approveAbove" | "dbPath", boolean>;

/** Validation, as in the design: which fields would block a save. */
export function validate(v: SettingsValues): SettingsErrors {
  const am = parseNum(v.autoMax);
  const ap = parseNum(v.approveAbove);
  return {
    autoMax: v.autoRelease && !(am > 0 && (isNaN(ap) || am < ap)),
    approveAbove: !(ap > 0),
    dbPath: !String(v.dbPath).trim(),
  };
}

/** Keys whose value differs from the saved baseline. */
export function changedKeys(v: SettingsValues, b: SettingsValues): SettingKey[] {
  return (Object.keys(v) as SettingKey[]).filter((k) => JSON.stringify(v[k]) !== JSON.stringify(b[k]));
}
