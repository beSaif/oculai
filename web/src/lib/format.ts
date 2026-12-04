import { FX_EUR_CHF, TODAY } from "./constants";
import type { Invoice } from "./types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Swiss number format: 12'400.00, negatives with a real minus: −1'250.00 */
export function fmt(n: number): string {
  const [int, dec] = Math.abs(n).toFixed(2).split(".");
  return (n < 0 ? "\u2212" : "") + int.replace(/\B(?=(\d{3})+(?!\d))/g, "'") + "." + dec;
}

/** "CHF 12'400.00" */
export function money(cur: string, n: number): string {
  return `${cur} ${fmt(n)}`;
}

/** Total converted to CHF. */
export function chf(x: Pick<Invoice, "cur" | "total">): number {
  return x.cur === "EUR" ? x.total * FX_EUR_CHF : x.total;
}

const T0 = utc(TODAY);
function utc(s: string): number {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Days from TODAY to the date (negative = in the past). */
export function days(s: string): number {
  return Math.round((utc(s) - T0) / 86400000);
}

/** 2026-12-20 → 20.12.2026 */
export function dmy(s: string): string {
  return `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}`;
}

/** 2026-12-20 → 20 Dec 2026 */
export function dayMonth(s: string, withYear = true): string {
  const d = Number(s.slice(8, 10));
  const m = MONTHS[Number(s.slice(5, 7)) - 1];
  return withYear ? `${d} ${m} ${s.slice(0, 4)}` : `${d} ${m}`;
}

/** "Due today", "Tomorrow", "In 5 days", "3 days overdue" */
export function dueText(due: string): string {
  const d = days(due);
  if (d < -1) return `${-d} days overdue`;
  if (d === -1) return "1 day overdue";
  if (d === 0) return "Due today";
  if (d === 1) return "Tomorrow";
  return `In ${d} days`;
}

/** "Today, 08:12" or "3 Dec, 16:44" */
export function receivedText(received: string): string {
  const prefix = days(received) === 0 ? "Today" : dayMonth(received, false);
  return `${prefix}, ${received.slice(11, 16)}`;
}
