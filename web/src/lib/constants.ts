/** "Today" kept for compatibility modules. */
export const TODAY = "2026-12-04";

/** Review reference date calibrated to the dataset closing window (May–Jul 2026). */
export const QUEUE_AS_OF = "2026-05-15";

/** Payment risk thresholds (real CHF & days from QUEUE_AS_OF). */
export const DUE_SOON_DAYS = 14;
export const HIGH_AMOUNT_CHF = 50000;

/** EUR → CHF rate used for totals. */
export const FX_EUR_CHF = 0.94;

/** label, text colour, background, border */
export const DECISION_STYLE: Record<"pay" | "not_pay", readonly [string, string, string, string]> = {
  pay: ["Pay", "#166534", "#f0fdf4", "#bbf7d0"],
  not_pay: ["Don’t pay", "#b42318", "#fef3f2", "#fecdca"],
};
