import { TODAY } from "./constants";

/** Swiss number format: 12'400.00 */
export function fmt(n: number): string {
  const [int, dec] = Math.abs(n).toFixed(2).split(".");
  return (n < 0 ? "-" : "") + int.replace(/\B(?=(\d{3})+(?!\d))/g, "'") + "." + dec;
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
