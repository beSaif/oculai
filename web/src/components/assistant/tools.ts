"use client";

import { derive, type Ctx } from "@/components/invoice/derive";
import { answer, forensics, money, validateField, type FieldKey } from "@/components/invoice/logic";
import { actions, getDetailState } from "@/components/invoice/store";
import { AUDIT_ACTORS, AUDIT_EVENTS } from "@/data/audit";
import { COMPARE_TABS } from "@/data/compare";
import { EVIDENCE_INVOICE_ID } from "@/data/evidence";
import { ISSUE_TEXT } from "@/data/inbox";
import { INVOICES } from "@/data/invoices";
import { FIELD_KEYS, PAGES, type PageName } from "@/lib/assistant/tool-defs";
import type { ToolCall } from "@/lib/assistant/protocol";
import { chf, days, dueText, fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import type { Invoice } from "@/lib/types";
import { currentScreen, pageName, whenScreen } from "./screen";
import { statusWord } from "./status";

/* Everything here runs in the browser, on the same state the screens use. The model
 * only chooses a tool and its arguments: which invoices exist, what the recommendation
 * is, whether something is an override and what the rules allow is decided here. */

export interface ToolEnv {
  push: (href: string) => void;
  openUpload: () => void;
}

export interface MailDraft {
  language: string;
  to: string;
  text: string;
}

export interface InvoiceRow {
  id: string;
  vendor: string;
  number: string;
  amount: string;
  due: string;
  rec: "pay" | "not_pay" | "review";
  status: string;
  issue: string;
}

export interface ToolOutput {
  ok: boolean;
  /** What the user reads in the chat, for example "Opened Inbox · Don’t pay". */
  label: string;
  /** What the model gets back. */
  result: unknown;
  mail?: MailDraft;
  /** Invoices found, shown to the user as a list so the facts do not depend on the model retelling them. */
  list?: InvoiceRow[];
}

const VIA = "assistant";
const REC_WORD = { pay: "Pay", not_pay: "Don’t pay", review: "Needs review" } as const;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const fail = (message: string, label = message): ToolOutput => ({ ok: false, label, result: { error: message } });

/** Finds an invoice by id, number or vendor name; without a reference, the one that is open. */
export function resolveInvoice(ref: unknown): Invoice | null {
  const r = str(ref).toLowerCase();
  if (!r) {
    const cur = currentScreen();
    const m = cur && /^invoice:(.+)$/.exec(cur.id);
    return m ? (INVOICES.find((x) => x.id === m[1]) ?? null) : null;
  }
  // Models sometimes pack more into the argument ("inv-002, field: iban").
  const id = /inv-\d{3}/.exec(r)?.[0];
  if (id) return INVOICES.find((x) => x.id === id) ?? null;
  return (
    INVOICES.find((x) => x.id === r) ??
    INVOICES.find((x) => x.number.toLowerCase() === r) ??
    INVOICES.find((x) => x.vendor.toLowerCase() === r) ??
    INVOICES.find((x) => x.vendor.toLowerCase().includes(r) || r.includes(x.vendor.toLowerCase())) ??
    null
  );
}

const ctxOf = (inv: Invoice): Ctx => derive(inv, getDetailState(), "normal");
const nameOf = (inv: Invoice) => `${inv.vendor} · ${inv.number}`;
const unknownInvoice = (ref: unknown) =>
  fail(`No invoice matches "${str(ref) || "(none given)"}". Use an id from the invoice list, for example inv-002.`, "Couldn’t find that invoice");

/* ---------- read ---------- */

function invoiceFacts(c: Ctx) {
  const { inv, d } = c;
  const S = getDetailState();
  const fx = forensics(inv);
  return {
    invoice_id: inv.id,
    vendor: inv.vendor,
    vendor_id: inv.vid ?? "not in vendor master",
    number: inv.number,
    file: `${inv.file} (${inv.source}, ${c.l.name})`,
    received: inv.received,
    amount: money(inv, c.total),
    amount_chf: Math.round(chf({ cur: inv.cur, total: c.total }) * 100) / 100,
    issue_date: inv.date,
    due_date: c.dueIso,
    due: dueText(c.dueIso),
    recommendation: c.ed,
    recommendation_reason: inv.reason,
    status: statusWord(S, inv.id),
    decided: c.dc ? { action: c.dc.action, by: c.dc.by, at: `${c.dc.day} ${c.dc.t}`, against_recommendation: c.dc.override, reason: c.dc.reason || null } : null,
    record_checks: c.checks.map((x) => ({ check: x.label, result: x.st, detail: x.detail })),
    file_checks: fx.map((x) => ({ check: x.label, result: x.ok ? "pass" : "fail", detail: x.detail })),
    fields: c.fields.map((f) => ({
      field: f.k,
      value: f.v,
      confidence: f.human ? "confirmed by a person" : f.c,
      ...(f.orig != null ? { first_read_as: f.orig } : {}),
    })),
    low_confidence_fields: c.fields.filter((f) => !f.human && f.c < 0.85).map((f) => f.k),
    line_items: c.am.lines.map((l) => `${l.d}: ${fmt(l.n)}`),
    purchase_order:
      inv.po === "—"
        ? { number: null, note: d.poNote ?? "No PO on the invoice" }
        : { number: inv.po, approved: money(inv, d.poAmt ?? 0), invoiced_before: money(inv, d.poUsed ?? 0), requested_by: d.req ?? null },
    vendor_record: inv.vid
      ? {
          contact: d.contact ?? null,
          verified_phone: d.phone,
          iban_on_file: d.rec ?? d.iban,
          bank_on_file: d.recBank ?? d.bank,
          ...(d.invPhone ? { phone_printed_on_invoice_not_on_file: d.invPhone } : {}),
          ...(d.bankNote ? { bank_on_invoice: `${d.bank} (${d.bankNote})` } : {}),
        }
      : null,
    earlier_payment: d.prev ? { payment: d.prev.pid, paid: d.prev.paid, released_by: d.prev.by } : null,
    supplier_called: S.called[inv.id] ? `yes, at ${S.called[inv.id]}` : "no",
    activity_this_session: (S.log[inv.id] || []).map((e) => `${e.t} ${e.what}${e.sub ? ` (${e.sub})` : ""}`),
    more_pages: [
      ...(inv.id === EVIDENCE_INVOICE_ID ? ["evidence"] : []),
      ...(COMPARE_IDS.includes(inv.id) ? ["compare"] : []),
    ],
  };
}

const COMPARE_IDS = ["inv-003", "inv-005"];

function findInvoices(a: Record<string, unknown>): ToolOutput {
  const S = getDetailState();
  const q = str(a.query).toLowerCase();
  const within = typeof a.due_within_days === "number" ? a.due_within_days : null;
  const rows = INVOICES.filter((x) => {
    const c = ctxOf(x);
    if (a.recommendation && c.ed !== a.recommendation) return false;
    if (a.status && statusWord(S, x.id) !== a.status) return false;
    if (within != null && days(c.dueIso) > within) return false;
    if (q && !`${x.vendor} ${x.number} ${x.id}`.toLowerCase().includes(q)) return false;
    return true;
  }).map((x) => {
    const c = ctxOf(x);
    return {
      invoice_id: x.id,
      vendor: x.vendor,
      number: x.number,
      amount: money(x, c.total),
      amount_chf: Math.round(chf({ cur: x.cur, total: c.total }) * 100) / 100,
      due: `${c.dueIso} (${dueText(c.dueIso)})`,
      recommendation: c.ed,
      status: statusWord(S, x.id),
      issue: c.inv.failed ? ISSUE_TEXT[c.inv.failed] : c.ed === "review" ? "Low-confidence fields to confirm" : "All checks pass",
    };
  });
  return {
    ok: true,
    label: `Looked through the invoices · ${rows.length} ${rows.length === 1 ? "match" : "matches"}`,
    list: rows.map((r) => ({ id: r.invoice_id, vendor: r.vendor, number: r.number, amount: r.amount, due: r.due.replace(/^.*\((.*)\)$/, "$1"), rec: r.recommendation, status: r.status, issue: r.issue })),
    result: {
      count: rows.length,
      shown_to_user_as_list: true,
      note: "The user already sees these rows as a list. Do not repeat them: say in two or three sentences what stands out and what to do first.",
      invoices: rows,
    },
  };
}

function searchAudit(a: Record<string, unknown>): ToolOutput {
  const S = getDetailState();
  const inv = a.invoice_id ? resolveInvoice(a.invoice_id) : null;
  if (a.invoice_id && !inv) return unknownInvoice(a.invoice_id);
  const words = str(a.query).toLowerCase().split(/\s+/).filter(Boolean);
  const past = AUDIT_EVENTS.map((e) => ({ when: e.ts.replace("T", " "), who: AUDIT_ACTORS[e.actor], what: e.text, invoice_id: e.invId ?? null, type: e.type as string }));
  const session = Object.entries(S.log).flatMap(([id, entries]) =>
    entries.map((e) => ({ when: `2026-12-04 ${e.t}`, who: "Saif K.", what: `${e.what}${e.sub ? ` (${e.sub})` : ""}`, invoice_id: id as string | null, type: "this session" })),
  );
  const all = past
    .concat(session)
    .filter((e) => (!inv || e.invoice_id === inv.id) && words.every((w) => `${e.who} ${e.what} ${e.type}`.toLowerCase().includes(w)))
    .sort((x, y) => (x.when < y.when ? 1 : -1));
  return {
    ok: true,
    label: `Searched the audit log · ${all.length} ${all.length === 1 ? "entry" : "entries"}`,
    result: { count: all.length, newest_first: all.slice(0, 12) },
  };
}

/* ---------- ui ---------- */

const STATIC_ROUTES: Partial<Record<PageName, string>> = {
  overview: routes.overview,
  inbox: routes.inbox,
  vendors: routes.vendors,
  audit: routes.audit,
  accuracy: routes.accuracy,
  settings: routes.settings,
  documents: routes.documents,
  demo: routes.demo,
};

async function go(env: ToolEnv, href: string) {
  const path = href.split("?")[0];
  if (location.pathname !== path) {
    env.push(href);
    for (let i = 0; i < 40 && location.pathname !== path; i++) await sleep(100);
  }
  await sleep(250);
  return location.pathname === path;
}

/** Highlights a field and scrolls its mark on the document into view. */
function pointAt(field: FieldKey) {
  actions.setHl(field);
  setTimeout(() => {
    // The mark of the highlighted field is the one with the ink outline (DocumentPanel).
    const mark = document.querySelector("main .outline-ink.outline-solid");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    mark?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  }, 80);
}

async function openInvoice(env: ToolEnv, inv: Invoice) {
  if (currentScreen()?.id === `invoice:${inv.id}`) return true;
  actions.select();
  env.push(routes.invoice(inv.id));
  return !!(await whenScreen(`invoice:${inv.id}`));
}

async function navigate(a: Record<string, unknown>, env: ToolEnv): Promise<ToolOutput> {
  const page = str(a.page) as PageName;
  if (!PAGES.includes(page)) return fail(`Unknown page "${page}". Pages: ${PAGES.join(", ")}.`, "Couldn’t open that page");

  if (page === "upload") {
    env.openUpload();
    return { ok: true, label: "Opened the upload dialog", result: { ok: true, now_showing: "Upload invoices dialog" } };
  }

  if (page === "invoice" || page === "evidence" || page === "compare") {
    const inv = resolveInvoice(a.invoice_id);
    if (!inv) return unknownInvoice(a.invoice_id);
    if (page === "evidence" && inv.id !== EVIDENCE_INVOICE_ID)
      return fail(`The evidence page exists only for ${EVIDENCE_INVOICE_ID} (the edited PDF). Open the invoice page instead.`, "No evidence page for this invoice");
    if (page === "compare" && !COMPARE_IDS.includes(inv.id))
      return fail(`The compare page exists only for ${COMPARE_IDS.join(" and ")} (${COMPARE_TABS.map((t) => t.label).join(", ")}). Open the invoice page instead.`, "No compare page for this invoice");
    const ok = page === "invoice" ? await openInvoice(env, inv) : await go(env, page === "evidence" ? routes.evidence(inv.id) : routes.compare(inv.id));
    if (!ok) return fail("The page did not open in time.", "Couldn’t open the page");
    const what = page === "invoice" ? nameOf(inv) : `${pageName(location.pathname)} · ${inv.vendor}`;
    return { ok: true, label: `Opened ${what}`, result: { ok: true, now_showing: what, invoice_id: inv.id } };
  }

  const href = STATIC_ROUTES[page];
  if (!href) return fail(`Unknown page "${page}".`, "Couldn’t open that page");
  if (!(await go(env, href))) return fail("The page did not open in time.", "Couldn’t open the page");

  let label = `Opened ${pageName(href)}`;
  if (page === "inbox") {
    const reg = await whenScreen("inbox");
    const cmd: Record<string, unknown> = {};
    if (str(a.inbox_tab)) cmd.tab = str(a.inbox_tab);
    if (typeof a.inbox_query === "string") cmd.query = a.inbox_query;
    if (typeof a.group_by_vendor === "boolean") cmd.grouped = a.group_by_vendor;
    if (reg && Object.keys(cmd).length) {
      reg.handle?.(cmd);
      await sleep(120);
    }
    const now = currentScreen();
    label = now?.id === "inbox" ? `Showing ${now.label}` : label;
    return { ok: true, label, result: { ok: true, now_showing: now?.label ?? "Inbox", state: now?.snapshot() } };
  }
  return { ok: true, label, result: { ok: true, now_showing: pageName(href) } };
}

async function showOnInvoice(a: Record<string, unknown>, env: ToolEnv): Promise<ToolOutput> {
  const inv = resolveInvoice(a.invoice_id);
  if (!inv) return a.invoice_id ? unknownInvoice(a.invoice_id) : fail("No invoice is open. Pass invoice_id.", "No invoice is open");
  if (!(await openInvoice(env, inv))) return fail("The invoice page did not open in time.", "Couldn’t open the invoice");

  const done: string[] = [];
  const view = str(a.document_view);
  if (view === "original" || view === "parsed") {
    actions.setDocMode(view);
    done.push(`${view} document`);
  }
  const tab = str(a.checks_tab);
  if (tab === "record" || tab === "file") {
    actions.setSideTab(inv.id, tab);
    done.push(`${tab} checks`);
  }
  const packed = str(a.invoice_id).toLowerCase();
  const field = (str(a.field) || FIELD_KEYS.find((k) => packed.includes(k)) || "") as FieldKey;
  if (field) {
    const f = ctxOf(inv).fields.find((x) => x.k === field);
    if (!f) return fail(`Unknown field "${field}". Fields: ${FIELD_KEYS.join(", ")}.`, "Couldn’t find that field");
    pointAt(field);
    done.unshift(`${f.label} highlighted`);
  }
  if (!done.length) return { ok: true, label: `Opened ${nameOf(inv)}`, result: { ok: true, now_showing: nameOf(inv) } };
  const text = done.join(", ");
  return { ok: true, label: text.charAt(0).toUpperCase() + text.slice(1) + ` · ${inv.vendor}`, result: { ok: true, showing: done } };
}

/** Runs a read or ui tool. */
export async function runTool(call: ToolCall, env: ToolEnv): Promise<ToolOutput> {
  const a = call.args;
  switch (call.name) {
    case "get_invoice": {
      const inv = resolveInvoice(a.invoice_id);
      if (!inv) return unknownInvoice(a.invoice_id);
      return { ok: true, label: `Read ${nameOf(inv)}`, result: invoiceFacts(ctxOf(inv)) };
    }
    case "find_invoices":
      return findInvoices(a);
    case "search_audit_log":
      return searchAudit(a);
    case "open_page":
      return navigate(a, env);
    case "show_on_invoice":
      return showOnInvoice(a, env);
    case "draft_supplier_email": {
      const inv = resolveInvoice(a.invoice_id);
      if (!inv) return unknownInvoice(a.invoice_id);
      const c = ctxOf(inv);
      // With the values as they stand now, corrections included.
      const m = answer("email", { ...c.inv, total: c.total, due: c.dueIso }, c.conf ?? undefined);
      const mail: MailDraft = { language: c.l.name, to: c.d.contact ?? inv.vendor, text: m.mail ?? "" };
      return {
        ok: true,
        label: `Drafted an email to ${inv.vendor}`,
        mail,
        result: { shown_to_user_as_card: true, language: mail.language, to: mail.to, draft: mail.text, sent: false },
      };
    }
    default:
      return fail(`There is no tool called "${call.name}".`, "Unknown tool");
  }
}

/* ---------- write: propose, then apply after the user approved ---------- */

export interface ProposalRow {
  k: string;
  v: string;
  tone?: "pay" | "stop" | "review";
}

export interface Proposal {
  title: string;
  rows: ProposalRow[];
  notes: string[];
  cta: string;
  danger: boolean;
  /** The user must type a reason (going against the recommendation). */
  needsReason: boolean;
  /** Reason suggested by the model; the user can change it. */
  reason: string;
}

type Plan =
  | { refuse: string }
  | {
      proposal: Proposal;
      apply: (reason: string) => unknown;
      /** For a single invoice: shown to the user before they are asked to approve. */
      show?: { invoice: Invoice; field?: FieldKey };
    };

/** Opens the invoice a proposal is about, so the user decides with the document in front of them. */
export async function showForProposal(show: { invoice: Invoice; field?: FieldKey }, env: ToolEnv) {
  if (!(await openInvoice(env, show.invoice))) return;
  if (show.field) pointAt(show.field);
}

const refuse = (message: string): Plan => ({ refuse: message });

function planDecision(a: Record<string, unknown>): Plan {
  const action = str(a.action);
  if (action !== "release" && action !== "block") return refuse('action must be "release" or "block".');
  const refs = Array.isArray(a.invoice_ids) ? a.invoice_ids : a.invoice_ids ? [a.invoice_ids] : a.invoice_id ? [a.invoice_id] : [];
  if (!refs.length) {
    const cur = resolveInvoice("");
    if (cur) refs.push(cur.id);
  }
  if (!refs.length) return refuse("Pass invoice_ids, or ask the user which invoice they mean.");
  const invs: Invoice[] = [];
  for (const r of refs) {
    const inv = resolveInvoice(r);
    if (!inv) return refuse(`No invoice matches "${str(r)}".`);
    if (!invs.includes(inv)) invs.push(inv);
  }

  const S = getDetailState();
  const closed = invs.filter((x) => S.dec[x.id]);
  if (closed.length)
    return refuse(
      closed.map((x) => `${x.id} is already ${statusWord(S, x.id).replace(/_/g, " ")}`).join("; ") +
        ". A decided invoice must be reopened on its page before it can be decided again.",
    );

  const ctxs = invs.map(ctxOf);
  const follows = (c: Ctx) => (action === "release" ? c.ed === "pay" : c.ed === "not_pay");
  const against = ctxs.filter((c) => !follows(c));
  if (against.length && invs.length > 1)
    return refuse(
      `${against.map((c) => `${c.inv.id} is recommended "${c.ed}"`).join("; ")}. Going against a recommendation is done one invoice at a time, with a reason.`,
    );

  const verb = action === "release" ? "Release" : "Block";
  const tone = action === "release" ? "pay" : "stop";

  if (invs.length > 1) {
    const total = ctxs.reduce((s, c) => s + chf({ cur: c.inv.cur, total: c.total }), 0);
    return {
      proposal: {
        title: `${verb} ${invs.length} invoices`,
        rows: [...ctxs.map((c) => ({ k: nameOf(c.inv), v: money(c.inv, c.total) })), { k: "Total", v: `CHF ${fmt(total)}`, tone }],
        notes: [action === "release" ? "All of them are recommended Pay and every check passes." : "All of them are recommended Don’t pay."],
        cta: `${verb} ${invs.length} invoices`,
        danger: action === "block",
        needsReason: false,
        reason: "",
      },
      apply: () => {
        const now = getDetailState();
        const open = invs.filter((x) => !now.dec[x.id]);
        if (action === "release") actions.bulkRelease(open, VIA);
        else open.forEach((x) => actions.decide(ctxOf(x).inv, "blocked", false, "", VIA));
        return {
          approved: true,
          done: open.map((x) => ({ invoice_id: x.id, outcome: action === "release" ? "released" : "blocked" })),
          still_open: stillOpen(),
          tell_user: `${action === "release" ? "Released" : "Blocked"} ${open.length} invoices. ${openLeft()}`,
        };
      },
    };
  }

  const c = ctxs[0];
  const inv = c.inv;
  const override = !follows(c);
  const lead = override && chf(inv) > 10000;
  const failed = c.checks.filter((x) => x.st === "fail");
  const notes: string[] = [];
  if (override) notes.push(`This goes against the recommendation (${REC_WORD[c.ed]}). Your reason is recorded in the audit log.`);
  if (override && c.ed === "review") notes.push("The low-confidence fields have not been confirmed.");
  if (lead) notes.push(`Above CHF 10'000 an override is not final: it goes to the AP lead for approval.`);
  if (!override && action === "release") notes.push("Follows the recommendation: all checks pass.");
  if (!override && action === "block") notes.push("Follows the recommendation. The AP lead is notified.");

  return {
    proposal: {
      title: lead ? `Send ${inv.vendor} to the AP lead` : `${verb} ${inv.vendor}`,
      rows: [
        { k: "Invoice", v: inv.number },
        { k: "Amount", v: money(inv, c.total) },
        { k: "Due", v: dueText(c.dueIso) },
        { k: "Recommendation", v: REC_WORD[c.ed], tone: c.ed === "pay" ? "pay" : c.ed === "review" ? "review" : "stop" },
        ...failed.map((x) => ({ k: "Failed check", v: `${x.label}: ${x.detail}`, tone: "stop" as const })),
      ],
      notes,
      cta: lead ? "Send to AP lead" : action === "release" ? (override ? "Release anyway" : "Release payment") : override ? "Block anyway" : "Block & flag",
      danger: action === "block" || override,
      needsReason: override,
      reason: override ? str(a.reason) : "",
    },
    show: { invoice: inv },
    apply: (reason) => {
      if (getDetailState().dec[inv.id]) return { approved: false, error: `${inv.id} was decided in the meantime.` };
      const now = ctxOf(inv);
      const stillOverride = action === "release" ? now.ed !== "pay" : now.ed !== "not_pay";
      const r = reason.trim();
      if (stillOverride && r.length < 10) return { approved: false, error: "A reason of at least 10 characters is required." };
      actions.decide(now.inv, action === "release" ? "released" : "blocked", stillOverride, stillOverride ? r : "", VIA);
      const outcome = stillOverride && chf(inv) > 10000 ? "sent to the AP lead for approval" : action === "release" ? "released" : "blocked";
      const told =
        outcome === "released"
          ? `Released ${nameOf(inv)} for payment.`
          : outcome === "blocked"
            ? `Blocked ${nameOf(inv)}; the AP lead is notified.`
            : `Sent ${nameOf(inv)} to the AP lead for approval. It is not released yet.`;
      return { approved: true, done: [{ invoice_id: inv.id, outcome }], still_open: stillOpen(), tell_user: `${told} ${openLeft()} You can undo it for 5 seconds on the invoice page.` };
    },
  };
}

const openLeft = () => {
  const n = stillOpen().length;
  return `${n} ${n === 1 ? "invoice is" : "invoices are"} still open.`;
};

function stillOpen(): string[] {
  const S = getDetailState();
  return INVOICES.filter((x) => !S.dec[x.id]).map((x) => x.id);
}

function planCorrection(a: Record<string, unknown>): Plan {
  const inv = resolveInvoice(a.invoice_id);
  if (!inv) return refuse(`No invoice matches "${str(a.invoice_id) || "(none given)"}".`);
  const key = str(a.field) as FieldKey;
  const c = ctxOf(inv);
  const f = c.fields.find((x) => x.k === key);
  if (!f) return refuse(`Unknown field "${key}". Fields: ${FIELD_KEYS.join(", ")}.`);
  if (getDetailState().dec[inv.id]) return refuse(`${inv.id} is already decided. Reopen it on its page before changing a field.`);
  // No value means "as it reads now": a confirmation.
  const res = validateField(key, str(a.value) || f.v);
  if ("err" in res) return refuse(res.err);

  if (res.v === f.v) {
    // Same value as read: that is a confirmation, which only a "Needs review" invoice needs.
    if (c.ed !== "review") return refuse(`${f.label} already reads ${f.v}. Nothing to change.`);
    return {
      proposal: {
        title: `Confirm the values on ${inv.vendor}`,
        rows: [
          { k: "Total", v: money(inv, c.total) },
          { k: "Due date", v: c.fields.find((x) => x.k === "due_date")?.v ?? "" },
        ],
        notes: ["Both were read with low confidence. Confirm only after comparing them with the document.", "Once confirmed, the recommendation becomes Pay."],
        cta: "Confirm as read",
        danger: false,
        needsReason: false,
        reason: "",
      },
      show: { invoice: inv, field: "total_amount" },
      apply: () => {
        actions.confirmAsRead(inv, VIA);
        const now = ctxOf(inv).ed;
        return { approved: true, confirmed: ["total_amount", "due_date"], recommendation_now: now, tell_user: `Confirmed the total and the due date as read. The recommendation is now ${REC_WORD[now]}.` };
      },
    };
  }

  return {
    proposal: {
      title: `Correct ${f.label.toLowerCase()} on ${inv.vendor}`,
      rows: [
        { k: "Invoice", v: inv.number },
        { k: "Now", v: f.v },
        { k: "Change to", v: res.v, tone: "review" },
        ...(f.orig != null ? [{ k: "First read as", v: f.orig }] : []),
      ],
      notes: ["The checks run again with the new value, and the change is logged under your name."],
      cta: "Apply correction",
      danger: false,
      needsReason: false,
      reason: "",
    },
    show: { invoice: inv, field: key },
    apply: () => {
      const now = ctxOf(inv);
      const field = now.fields.find((x) => x.k === key);
      if (!field) return { approved: false, error: "Field not found." };
      actions.applyFieldEdit(inv, field, res.v, VIA);
      const after = ctxOf(inv);
      const bad = after.checks.filter((x) => x.st === "fail").map((x) => x.label);
      return {
        approved: true,
        field: key,
        value: res.v,
        recommendation_now: after.ed,
        failed_checks_now: bad,
        tell_user: `Corrected the ${f.label.toLowerCase()} to ${res.v}. The checks ran again: ${bad.length ? `still failing: ${bad.join(", ")}` : "all pass"}. The recommendation is ${REC_WORD[after.ed]}.`,
      };
    },
  };
}

/** Checks a write call against the rules and returns the card to show, or why it is refused. */
export function planWrite(call: ToolCall): Plan {
  if (call.name === "propose_decision") return planDecision(call.args);
  if (call.name === "propose_correction") return planCorrection(call.args);
  return refuse(`There is no tool called "${call.name}".`);
}
