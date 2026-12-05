/** "Today" for the app. Relative dates are computed from this. */
export const TODAY = "2026-12-04";

/** EUR → CHF rate used for totals. */
export const FX_EUR_CHF = 0.94;

/** label, text colour, background, border */
export const DECISION_STYLE: Record<"pay" | "not_pay", readonly [string, string, string, string]> = {
  pay: ["Pay", "#166534", "#f0fdf4", "#bbf7d0"],
  not_pay: ["Don’t pay", "#b42318", "#fef3f2", "#fecdca"],
};
