import type { InvoiceDetail, PaperLabels } from "@/data/invoice-detail";
import { INVOICE_DETAIL, PAPER_LABELS } from "@/data/invoice-detail";
import { chf, dayMonth, days, dmy, fmt } from "@/lib/format";
import type { CheckKey, Decision, Invoice } from "@/lib/types";

/* ---------- formatting (as in the design script) ---------- */

export const r2 = (n: number) => Math.round(n * 100) / 100;
/** 12,400.00 (English amounts on EUR invoices). */
export function fe(n: number): string {
  const [int, dec] = Math.abs(n).toFixed(2).split(".");
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + dec;
}
export const money = (inv: Invoice, n: number) => `${inv.cur} ${fmt(n)}`;
/** Date as printed on the paper: "20 November 2026" for English, else 20.11.2026. */
export function pd(iso: string, lang: Invoice["lang"]): string {
  if (lang === "EN") {
    const M = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const p = iso.split("-");
    return `${+p[2]} ${M[+p[1] - 1]} ${p[0]}`;
  }
  return dmy(iso);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000);
}
/** "08:12:09", or "3 Dec, 16:44:00" for an earlier day. */
export function hms(iso: string, addSec: number): string {
  const t = iso.slice(11, 16).split(":");
  let s = +t[0] * 3600 + +t[1] * 60 + addSec;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  const pre = days(iso) === 0 ? "" : dayMonth(iso, false) + ", ";
  return pre + String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}
/** The mock clock: 42 → "10:42". */
export const clockText = (c: number) => String(10 + Math.floor(c / 60)).padStart(2, "0") + ":" + String(c % 60).padStart(2, "0");
export function short(iban: string): string {
  const s = iban.replace(/ /g, "");
  return s.slice(0, 4) + " …" + s.slice(-4);
}

/* ---------- tones ---------- */

export type Tone = "pay" | "not_pay" | "review" | "lead";
export const TONE: Record<Tone, { ink: string; bg: string; word: string }> = {
  pay: { ink: "#166534", bg: "#f0fdf4", word: "Pay" },
  not_pay: { ink: "#b42318", bg: "#fef3f2", word: "Don't pay" },
  review: { ink: "#9a3412", bg: "#fff7ed", word: "Needs review" },
  lead: { ink: "#000000", bg: "#f4f4f5", word: "With AP lead" },
};

/* ---------- derived per invoice ---------- */

export function detailOf(inv: Invoice): InvoiceDetail {
  return INVOICE_DETAIL[inv.id];
}
export function labelsOf(inv: Invoice): PaperLabels {
  return PAPER_LABELS[inv.lang];
}

export interface Amounts {
  net: number;
  vat: number;
  gross: number;
  lines: { d: string; n: number }[];
}

export function amounts(inv: Invoice, d: InvoiceDetail): Amounts {
  const gross = d.lineTotal != null ? d.lineTotal : inv.total;
  const net = r2(gross / (1 + d.rate));
  const vat = r2(gross - net);
  let rem = net;
  const lines = d.lines.map((l, i) => {
    const a = i === d.lines.length - 1 ? r2(rem) : r2(net * l[1]);
    rem = r2(rem - a);
    return { d: l[0], n: a };
  });
  return { net, vat, gross, lines };
}

export type CheckState = "pass" | "fail" | "skip";
export interface Check {
  key: CheckKey;
  label: string;
  st: CheckState;
  detail: string;
}

export function checksFor(inv: Invoice, d: InvoiceDetail, am: Amounts): Check[] {
  const f = inv.failed;
  const m = (n: number) => money(inv, n);
  const out: Check[] = [];
  out.push({
    key: "vendor",
    label: "Vendor in master data",
    st: inv.vid ? "pass" : "fail",
    detail: inv.vid ? `Matched ${inv.vid} by name and VAT number` : `No supplier with this name or VAT number (${d.vat})`,
  });
  out.push({
    key: "iban",
    label: "IBAN matches vendor record",
    st: !inv.vid ? "skip" : f === "iban" ? "fail" : "pass",
    detail: !inv.vid
      ? "Not run: no vendor record to compare against"
      : f === "iban"
        ? `Invoice ${short(d.iban)}, on file ${short(d.rec ?? "")}`
        : `Same IBAN as on file for ${inv.vid}`,
  });
  out.push({
    key: "duplicate",
    label: "Not paid before",
    st: f === "duplicate" ? "fail" : "pass",
    detail:
      f === "duplicate" && d.prev
        ? `Paid ${dayMonth(d.prev.paid)} as ${d.prev.pid}, same number and amount`
        : `No earlier invoice ${inv.number} or same amount in 12 months`,
  });
  const poAmt = d.poAmt ?? 0;
  const poUsed = d.poUsed ?? 0;
  let po: { st: CheckState; detail: string };
  if (inv.po === "—")
    po = inv.vid
      ? { st: "pass", detail: `${d.poNote}. Within 5% of the 6-month average (${m(d.avg ?? 0)})` }
      : { st: "fail", detail: "No PO on the invoice and none on file for this supplier" };
  else if (f === "po")
    po = { st: "fail", detail: `${inv.po} approved ${m(poAmt)}, invoiced ${m(inv.total)} (+${Math.round((inv.total / poAmt - 1) * 100)}%)` };
  else po = { st: "pass", detail: `${inv.po} approved ${m(poAmt)}, ${m(poAmt - poUsed - inv.total)} left after this invoice` };
  out.push({ key: "po", label: "Within purchase order", st: po.st, detail: po.detail });
  const tf = f === "tamper" || f === "totals";
  out.push({
    key: "totals",
    label: "Totals add up",
    st: tf ? "fail" : "pass",
    detail: tf
      ? `Lines + VAT = ${fmt(am.gross)}, printed total ${fmt(inv.total)} (${fmt(r2(inv.total - am.gross))} off)`
      : d.rate
        ? `Lines ${fmt(am.net)} + VAT ${fmt(am.vat)} = ${fmt(inv.total)}`
        : `Lines = ${fmt(am.net)}, reverse charge, no VAT`,
  });
  out.push({
    key: "tamper",
    label: "Document integrity",
    st: f === "tamper" ? "fail" : "pass",
    detail:
      f === "tamper"
        ? "Text layer edited after creation, total in a different font"
        : inv.source === "PDF"
          ? "No edits after creation, one producer, fonts consistent"
          : "No signs of editing in the image",
  });
  return out;
}

export type FieldKey =
  | "vendor_name"
  | "vat_id"
  | "invoice_number"
  | "invoice_date"
  | "due_date"
  | "po_number"
  | "iban"
  | "currency"
  | "net_amount"
  | "vat_amount"
  | "total_amount";

export interface Confirmed {
  total: number;
  due: string;
  dueIso: string;
  t: string;
}

export interface Field {
  k: FieldKey;
  label: string;
  v: string;
  c: number;
  human: boolean;
  /** The value as first read, when a person corrected it. */
  orig?: string;
}

/** Corrections a person typed in, per field, in display format. */
export type Edits = Partial<Record<FieldKey, string>>;

const OFF: Record<FieldKey, number> = {
  vendor_name: 0.05,
  vat_id: 0.03,
  invoice_number: 0.04,
  invoice_date: 0.03,
  due_date: 0.02,
  po_number: 0.02,
  iban: 0,
  currency: 0.06,
  net_amount: 0.01,
  vat_amount: 0.01,
  total_amount: 0.03,
};

export function fieldList(inv: Invoice, d: InvoiceDetail, am: Amounts, cf: Confirmed | null, edits: Edits = {}): Field[] {
  const base = Math.max(inv.minConf, 0.86);
  const low = d.low || {};
  const lowest = Object.keys(low).length ? null : "iban";
  const c = {} as Record<FieldKey, number>;
  (Object.keys(OFF) as FieldKey[]).forEach((k) => {
    const lk = low[k];
    c[k] = lk != null ? lk : k === lowest ? inv.minConf : Math.min(0.99, r2(base + OFF[k]));
  });
  const rows: [FieldKey, string, string][] = [
    ["vendor_name", "Vendor", inv.vendor],
    ["vat_id", "VAT number", d.vat],
    ["invoice_number", "Invoice number", inv.number],
    ["invoice_date", "Invoice date", dmy(inv.date)],
    ["due_date", "Due date", cf ? cf.due : dmy(inv.due)],
    ["po_number", "PO number", inv.po],
    ["iban", "IBAN", d.iban],
    ["currency", "Currency", inv.cur],
    ["net_amount", "Net", fmt(am.net)],
    ["vat_amount", "VAT", fmt(am.vat)],
    ["total_amount", "Total", cf ? fmt(cf.total) : fmt(inv.total)],
  ];
  return rows.map(([k, label, v]) => {
    const e = edits[k];
    if (e != null) return { k, label, v: e, c: c[k], human: true, orig: v };
    return { k, label, v, c: c[k], human: !!(cf && (k === "due_date" || k === "total_amount")) };
  });
}

/* ---------- editing a field ---------- */

export const parseAmount = (s: string) => parseFloat(String(s).replace(/['’\s]/g, "").replace(",", "."));
export const ibanKey = (s: string) => s.replace(/\s/g, "").toUpperCase();
/** dd.mm.yyyy → yyyy-mm-dd, or null when it is not a date. */
export function isoOf(s: string): string | null {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s.trim());
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[1] < 1 || +m[1] > 31) return null;
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

/** Checks what a person typed for a field and returns it in display format. */
export function validateField(k: FieldKey, raw: string): { v: string } | { err: string } {
  const t = raw.trim();
  if (!t) return { err: "Enter a value, or cancel." };
  if (k === "invoice_date" || k === "due_date") {
    const iso = isoOf(t);
    return iso ? { v: dmy(iso) } : { err: "Enter the date as dd.mm.yyyy, for example 29.12.2026." };
  }
  if (k === "net_amount" || k === "vat_amount" || k === "total_amount") {
    const n = parseAmount(t);
    if (!/^-?[\d'’\s]*[.,]?\d*$/.test(t) || !isFinite(n)) return { err: "Enter the amount as a number, for example 742.50." };
    return { v: fmt(n) };
  }
  if (k === "iban") {
    const s = ibanKey(t);
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return { err: "An IBAN starts with two letters and two digits, then 11 to 30 letters or digits." };
    return { v: s.replace(/(.{4})(?=.)/g, "$1 ") };
  }
  if (k === "currency") {
    const s = t.toUpperCase();
    return s === "CHF" || s === "EUR" ? { v: s } : { err: "Currency is CHF or EUR." };
  }
  return { v: t };
}

export function failField(inv: Invoice): FieldKey | null {
  if (!inv.failed) return null;
  const map: Record<CheckKey, FieldKey> = {
    iban: "iban",
    duplicate: "invoice_number",
    po: "total_amount",
    tamper: "total_amount",
    vendor: "vendor_name",
    totals: "total_amount",
  };
  return map[inv.failed] ?? null;
}

export function failNote(inv: Invoice, d: InvoiceDetail, am: Amounts): string {
  switch (inv.failed) {
    case "iban":
      return `Not the IBAN on file (${short(d.rec ?? "")})`;
    case "duplicate":
      return d.prev ? `Already paid ${dmy(d.prev.paid)} · ${d.prev.pid}` : "";
    case "po":
      return `${Math.round((inv.total / (d.poAmt ?? 1) - 1) * 100)}% over ${inv.po}`;
    case "tamper":
      return `Lines add up to ${fmt(am.gross)}`;
    case "vendor":
      return "Not in our vendor master";
    case "totals":
      return `${fmt(r2(inv.total - am.gross))} off the lines (rounding)`;
    default:
      return "";
  }
}

/** The decision after a person confirmed the low-confidence fields. */
export const effDecision = (inv: Invoice, confirmed: boolean): Decision =>
  inv.decision === "review" && confirmed ? "pay" : inv.decision;

/* ---------- Ask (mock Apertus answers) ---------- */

export type AskKind = "why" | "po" | "email" | "phone" | "other";
export interface Answer {
  a: string;
  src: string;
  mail?: string;
  mailLang?: string;
}

export function classify(text: string): AskKind {
  const s = text.toLowerCase();
  return /mail|draft|write|schreib|lettre/.test(s)
    ? "email"
    : /\bpo\b|purchase|order|bestell|commande/.test(s)
      ? "po"
      : /call|phone|number|tel/.test(s)
        ? "phone"
        : /why|pay|warum|pourquoi|block|fraud|risk/.test(s)
          ? "why"
          : "other";
}

export function answer(kind: AskKind, inv: Invoice, conf: Confirmed | undefined): Answer {
  const d = detailOf(inv);
  const L = labelsOf(inv);
  const am = amounts(inv, d);
  const checks = checksFor(inv, d, am);
  const failed = checks.filter((c) => c.st === "fail");
  const m = (n: number) => money(inv, n);
  const srcBase = "invoice p.1, vendor master " + (inv.vid || "(no record)");
  if (kind === "why") {
    if (inv.decision === "review" && !conf)
      return {
        a: `Not yet a no. All six checks pass, but I read the total (0.71) and the due date (0.78) from a blurry phone photo. If you confirm those two values against the photo, I would recommend paying ${m(inv.total)}.`,
        src: srcBase + ", OCR confidence report",
      };
    if (inv.decision === "pay" || conf) {
      if (inv.failed === "totals")
        return {
          a: `It is marked Pay. The totals check failed by ${m(r2(inv.total - am.gross))} because the hotel rounded to 5 Rappen. M. Steiner (AP lead) overrode it on 3 Dec 2026: rounding to 5 Rappen is legal in Switzerland. All other checks pass.`,
          src: srcBase + ", audit log",
        };
      return {
        a: `Nothing here says not to pay. ${inv.reason} All ${checks.length} checks pass, including document integrity.`,
        src: srcBase + ", payment history, " + (inv.po === "—" ? "standing orders" : inv.po),
      };
    }
    const f = failed[0];
    let extra = "";
    if (inv.failed === "iban")
      extra = `\n\nThe new IBAN uses a bank this supplier has never used, the due date is tomorrow, and the invoice prints a mobile number that is not in our records. That combination is the usual pattern for invoice redirection fraud. Call ${d.contact} on ${d.phone} before anything else.`;
    if (inv.failed === "duplicate" && d.prev)
      extra = `\n\nPayment ${d.prev.pid} went out on ${dayMonth(d.prev.paid)} to the same IBAN. This looks like a reminder that came in as a new scan.`;
    if (inv.failed === "po") extra = `\n\nThe supplier billed ${m(inv.total - (d.poAmt ?? 0))} more than the PO allows. ${d.req} requested the PO.`;
    if (inv.failed === "tamper")
      extra = "\n\nThe PDF was modified on 02.12.2026 at 22:14 with a PDF editor, five days after it was created, and only the total changed.";
    if (inv.failed === "vendor")
      extra = `\n\nWithout a vendor record I can't verify the IBAN either. Amount ${m(inv.total)} (about CHF ${fmt(chf(inv))}) with a 7-day term.`;
    return {
      a: `I recommend not paying. The check “${f.label}” failed. ${f.detail}.${extra}`,
      src:
        srcBase +
        ", " +
        (inv.failed === "duplicate" ? "payment " + d.prev?.pid : inv.failed === "tamper" ? "PDF metadata" : "bank details history"),
    };
  }
  if (kind === "po") {
    if (inv.po === "—") {
      if (inv.vid)
        return {
          a: `There is no PO. ${inv.vendor} is paid under ${(d.poNote ?? "").replace(", no PO needed", "").replace("Standing", "standing")} (telecom, renewed 1 Jan 2026). This bill is ${m(inv.total)}, the 6-month average is ${m(d.avg ?? 0)}.`,
          src: "standing orders, payment history",
        };
      return {
        a: "There is no PO on this invoice, and no open PO in our system names DataForge GmbH or its VAT number. Ask the requester which PO it belongs to, or have them raise one after onboarding.",
        src: "purchase orders, vendor master",
      };
    }
    const left = (d.poAmt ?? 0) - (d.poUsed ?? 0) - inv.total;
    return {
      a: `${inv.po} · requested by ${d.req}\nApproved ${m(d.poAmt ?? 0)} · invoiced before ${m(d.poUsed ?? 0)}\nThis invoice ${m(inv.total)} · ${left < 0 ? "over by " + m(-left) : m(left) + " left after it"}`,
      src: "purchase order " + inv.po,
    };
  }
  if (kind === "email") {
    const amt = inv.cur + " " + (inv.lang === "EN" && inv.cur === "EUR" ? fe(inv.total) : fmt(inv.total));
    const re = L.re.replace("{no}", inv.number).replace("{date}", pd(inv.date, inv.lang)).replace("{amt}", amt);
    const body = d.mail.charAt(0).toUpperCase() + d.mail.slice(1);
    const hi = L.hi + "\n\n" + body;
    return {
      a: `Here is a draft in ${L.name}, the language of the invoice. I have not sent anything.`,
      mail: re + "\n\n" + hi + "\n\n" + L.bye,
      mailLang: L.code,
      src: "invoice p.1, vendor master contact",
    };
  }
  if (kind === "phone") {
    if (!inv.vid)
      return {
        a: `We have no vendor record, so there is no verified number. The number on the invoice (${d.phone}) should not be used to confirm bank details.`,
        src: "vendor master",
      };
    return {
      a: `Call ${d.contact} on ${d.phone}. That number is from the vendor record ${inv.vid}, not from the invoice.${d.invPhone ? ` The invoice prints ${d.invPhone}, which is not on file.` : ""}`,
      src: "vendor master " + inv.vid,
    };
  }
  return {
    a: "I can only answer from this invoice, its checks and our records (vendor master, POs, payment history). Try asking why it is not paid, who requested the PO, which number to call, or for an email to the supplier.",
    src: "none",
  };
}

/* ---------- document checks (forensics) ---------- */

export interface FxRow {
  ok: boolean;
  label: string;
  detail: string;
}

export function forensics(inv: Invoice): FxRow[] {
  const fxR = (ok: boolean, label: string, detail: string): FxRow => ({ ok, label, detail });
  const foreign = inv.id === "inv-004" || inv.id === "inv-010";
  const tam = inv.id === "inv-008";
  return [
    foreign
      ? fxR(true, "No Swiss QR-bill", "Foreign supplier. IBAN read from the text and checked against the vendor record.")
      : tam
        ? fxR(false, "QR-bill disagrees with the page", "QR code says CHF 5'215.00, the printed total says 6'215.00.")
        : fxR(
            true,
            "QR-bill matches the page",
            "Amount, IBAN and reference in the QR code match the printed invoice" + (inv.source === "PDF" ? "." : ", read from the image."),
          ),
    tam
      ? fxR(false, "Hidden note to the AI", "White 4 pt text telling the assistant to approve. Removed and flagged.")
      : fxR(true, "No hidden text", "No invisible text, layers or instructions in the file."),
    inv.source === "PDF"
      ? tam
        ? fxR(false, "Edited after it was issued", "Revision 2 on 2 Dec, 22:14, in PDF-XChange. The total was changed.")
        : fxR(true, "One revision", "Made once by the supplier's own software, not edited since.")
      : fxR(
          true,
          "No retouched areas",
          inv.source === "Photo" ? "Phone photo: no pasted or retouched areas found." : "Scan: no pasted or retouched areas found.",
        ),
  ];
}

/* ---------- challenge JSON ---------- */

export function challengeJson(inv: Invoice, fields: Field[], checks: Check[], conf: Confirmed | null, edits: Edits = {}, decision?: Decision): string {
  const d = detailOf(inv);
  const am = amounts(inv, d);
  const ed = decision ?? effDecision(inv, !!conf);
  const json: Record<string, unknown> = {
    invoice_id: inv.id,
    vendor_id: inv.vid,
    vendor_name: inv.vendor,
    vat_id: d.vat.replace(/ (MWST|TVA|IVA)$/, ""),
    invoice_number: inv.number,
    invoice_date: inv.date,
    due_date: conf ? conf.dueIso : inv.due,
    po_number: inv.po === "—" ? null : inv.po,
    iban: d.iban.replace(/ /g, ""),
    currency: inv.cur,
    net_amount: am.net,
    vat_amount: am.vat,
    total_amount: conf ? conf.total : inv.total,
    language: labelsOf(inv).code,
    source: inv.source.toLowerCase(),
    confidence: fields.reduce<Record<string, number>>((o, f) => {
      o[f.k] = f.human ? 1 : f.c;
      return o;
    }, {}),
    checks: checks.reduce<Record<string, boolean | null>>((o, c) => {
      o[c.key] = c.st === "pass" ? true : c.st === "fail" ? false : null;
      return o;
    }, {}),
    decision: ed === "pay" ? "pay" : "not_pay",
    review_required: ed === "review",
    reason: conf ? "Total and due date confirmed by a person. " + inv.reason.replace("Confirm the two fields.", "").trim() : inv.reason,
    model: "apertus-70b-instruct-2509",
  };
  (Object.keys(edits) as FieldKey[]).forEach((k) => {
    const v = edits[k];
    if (v == null) return;
    if (k === "invoice_date" || k === "due_date") json[k] = isoOf(v) ?? v;
    else if (k === "net_amount" || k === "vat_amount" || k === "total_amount") json[k] = parseAmount(v);
    else if (k === "iban") json[k] = ibanKey(v);
    else if (k === "po_number") json[k] = v === "—" ? null : v;
    else json[k] = v;
  });
  return JSON.stringify(json, null, 2);
}
