"use client";

import { DOC_FIELDS, findDoc, parseField, reasonOf, showField, sourceLabel, vendorHistory, vendorId, viewOf, type DocCheckKey, type DocField, type DocRow, type DocView, type RiskBand } from "@/lib/dataset";
import { datasetActions, getDataset, rowsOf, statusOf, type DocDecision, type LogEvent } from "@/lib/dataset-store";
import { FIELD_KEYS, PAGES, type PageName } from "@/lib/assistant/tool-defs";
import type { ToolCall } from "@/lib/assistant/protocol";
import { dmy, fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import { currentScreen, pageName, rowById, whenScreen } from "./screen";

/* Everything here runs in the browser, on the same state the screens use. The model
 * only chooses a tool and its arguments: which invoices exist, what the recommendation
 * is, whether something goes against it and what the rules allow is decided here. */

export interface ToolEnv {
  push: (href: string) => void;
}

export interface InvoiceRow {
  id: string;
  vendor: string;
  number: string;
  amount: string;
  due: string;
  rec: "pay" | "not_pay";
  status: string;
  issue: string;
  riskScore?: number;
  riskBand?: RiskBand;
}

export interface ToolOutput {
  ok: boolean;
  /** What the user reads in the chat, for example "Opened Inbox · Don’t pay". */
  label: string;
  /** What the model gets back. */
  result: unknown;
  /** Invoices found, shown to the user as a list so the facts do not depend on the model retelling them. */
  list?: InvoiceRow[];
}

const REC_WORD = { pay: "Pay", not_pay: "Don’t pay" } as const;
/** Real invoices are only ever pay or not_pay; the shared row type also allows review. */
const recOf = (x: DocRow): "pay" | "not_pay" => (x.decision === "pay" ? "pay" : "not_pay");
const LIST_MAX = 25;
const BULK_MAX = 50;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const fail = (message: string, label = message): ToolOutput => ({ ok: false, label, result: { error: message } });
const FIELD_LABEL = Object.fromEntries(DOC_FIELDS.map((f) => [f.k, f.label])) as Record<DocField, string>;
const isField = (k: string): k is DocField => (FIELD_KEYS as readonly string[]).includes(k);

/* ---------- finding an invoice ---------- */

/** Of several matches, the one most likely meant: open before decided, Don’t pay before Pay. */
const rank = (x: DocRow) => (x.status === "open" ? 0 : 2) + (x.decision === "not_pay" ? 0 : 1);
const best = (xs: DocRow[]) => [...xs].sort((a, b) => rank(a) - rank(b))[0] ?? null;

/** The invoices a reference could mean, in the data set shown now: by id, invoice number or vendor name. */
function matches(ref: string): DocRow[] {
  const r = ref.toLowerCase();
  // Models sometimes pack more into the argument ("doc-00aa7906af32, field: iban").
  const id = /doc-[0-9a-f]{12}/.exec(r)?.[0];
  if (id) {
    const row = rowById(id);
    return row ? [row] : [];
  }
  const rows = rowsOf(getDataset());
  for (const test of [
    (x: DocRow) => x.number.toLowerCase() === r,
    (x: DocRow) => x.vendor.toLowerCase() === r,
    (x: DocRow) => x.vendor.toLowerCase().includes(r) || (x.vendor !== "No vendor name" && r.includes(x.vendor.toLowerCase())),
  ]) {
    const hit = rows.filter(test);
    if (hit.length) return hit;
  }
  return [];
}

/** The id open on screen, if an invoice page is shown. */
const openId = () => /^invoice:(.+)$/.exec(currentScreen()?.id ?? "")?.[1] ?? null;

/** Finds an invoice by id, number or vendor name; without a reference, the one that is open. */
export function resolveInvoice(ref: unknown): DocRow | null {
  const r = str(ref);
  if (!r) {
    const id = openId();
    return id ? rowById(id) : null;
  }
  return best(matches(r));
}

function viewById(id: string): DocView | null {
  const doc = findDoc(id);
  return doc ? viewOf(doc.rec, doc.split, getDataset().edits[id]) : null;
}

const nameOf = (x: DocRow) => `${x.vendor} · ${x.number}`;
const amountOf = (x: DocRow) => (x.ds.noTotal ? "no total" : `${x.cur} ${fmt(x.total)}`);
const unknownInvoice = (ref: unknown) =>
  fail(`No invoice matches "${str(ref) || "(none given)"}" in the ${sourceLabel(getDataset().source).toLowerCase()}. Use find_invoices to look it up.`, "Couldn’t find that invoice");

/* ---------- read ---------- */

function invoiceFacts(row: DocRow, v: DocView) {
  const S = getDataset();
  const train = v.split === "train";
  const others = matches(row.vendor).filter((x) => x.id !== row.id);
  return {
    invoice_id: row.id,
    data_set: sourceLabel(v.split),
    vendor: row.vendor,
    vendor_id: v.vendor ? vendorId(v.vendor.vendor_key) : "not in the company database",
    number: row.number,
    amount: amountOf(row),
    chf_amount: Math.round(row.chf * 100) / 100,
    issue_date: v.flat.issued_on ? dmy(v.flat.issued_on) : null,
    due_date: v.flat.due_on ? dmy(v.flat.due_on) : null,
    pages: v.rec.pages,
    recommendation: v.decision,
    recommendation_reason: reasonOf(v),
    recommendation_source: v.rechecked
      ? "the 8 checks, re-run after a correction"
      : train
        ? "the known right answer (train set)"
        : "the model's answer (test set, no known answer)",
    ...(train ? { model_said: v.rec.modelDisp, model_wrong: v.modelWrong } : {}),
    status: statusOf(S, row.id),
    risk: {
      score: row.risks.score,
      band: row.risks.band,
      model: row.risks.model,
      m_ocr: row.risks.mOcr,
      m_llm: row.risks.mLlm,
      payment: row.risks.payment,
      p_due: row.risks.pDue,
      p_size: row.risks.pSize,
      ocr_note: row.risks.ocrNote,
      llm_note: row.risks.llmNote,
      due_note: row.risks.dueNote,
      size_note: row.risks.sizeNote,
      action_note: row.risks.actionNote,
    },
    ...(v.rec.diag
      ? {
          diag: {
            scan: v.rec.diag.scan,
            ocr_min: v.rec.diag.ocrMin,
            ocr_low_lines: v.rec.diag.ocrLow,
            vat_ok: v.rec.diag.vatOk,
            vat_sum: v.rec.diag.vatSum,
            qr_present: v.rec.diag.qrPresent,
            guard: v.rec.diag.guard,
          },
        }
      : {}),
    ...(vendorHistory(v.flat.uid)
      ? {
          vendor_history: {
            paid_count: vendorHistory(v.flat.uid)!.count,
            avg_chf: Math.round(vendorHistory(v.flat.uid)!.avgChf * 100) / 100,
            ratio_vs_avg:
              vendorHistory(v.flat.uid)!.avgChf > 0
                ? Math.round((row.chf / vendorHistory(v.flat.uid)!.avgChf) * 10) / 10
                : null,
          },
        }
      : { vendor_history: null }),
    checks: v.checks.map((c) => ({ check: c.key, label: c.label, result: c.st, detail: c.detail })),
    fields: DOC_FIELDS.map(({ k, label }) => ({
      field: k,
      label,
      value: showField(k, v.flat[k]),
      ...(v.edited.includes(k) ? { corrected_by_user: true, before: showField(k, v.base[k]) } : {}),
      ...(v.diffs.includes(k) ? { model_read_it_as: showField(k, v.model[k]) } : {}),
    })),
    other_invoices_from_this_vendor: others.slice(0, 8).map((x) => x.id),
    activity_this_session: S.log
      .filter((e) => e.id === row.id)
      .map((e) => `${e.t.slice(11, 16)} ${describe(e)}`),
  };
}

function describe(e: LogEvent): string {
  if (e.kind === "edit") return `corrected ${FIELD_LABEL[e.k].toLowerCase()} from ${showField(e.k, e.from)} to ${showField(e.k, e.to)}`;
  if (e.kind === "decide") return `${e.dec}${e.against ? " against the recommendation" : ""}`;
  return "reopened";
}

function findInvoices(a: Record<string, unknown>): ToolOutput {
  const S = getDataset();
  const q = str(a.query).toLowerCase();
  const check = str(a.failed_check) as DocCheckKey | "";
  const minRisk = typeof a.min_risk === "number" ? a.min_risk : null;
  const dueMonth = str(a.due_month);
  const sortBy = str(a.sort_by);
  const rows = rowsOf(S)
    .filter((x) => {
      if (a.recommendation && x.decision !== a.recommendation) return false;
      if (a.status && x.status !== a.status) return false;
      if (a.model_wrong === true && !x.ds.modelSaid) return false;
      if (minRisk !== null && x.risks.score < minRisk) return false;
      if (a.overdue === true && !x.risks.overdue) return false;
      if (dueMonth && !(x.ds.due ?? "").startsWith(dueMonth)) return false;
      if (a.ocr_or_vat_risk === true && !x.risks.ocrRisk && !x.risks.llmRisk && x.risks.mOcr < 25 && x.risks.mLlm < 20) return false;
      if (check && !viewById(x.id)?.failing.some((c) => c.key === check)) return false;
      if (q && !`${x.vendor} ${x.number} ${x.id}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((x, y) => {
      if (sortBy === "risk") return y.risks.score - x.risks.score || x.dueDays - y.dueDays || y.chf - x.chf;
      if (sortBy === "due") return x.dueDays - y.dueDays || y.risks.score - x.risks.score;
      return y.chf - x.chf;
    });
  const shown = rows.slice(0, LIST_MAX).map((x) => ({
    invoice_id: x.id,
    vendor: x.vendor,
    number: x.number,
    amount: amountOf(x),
    due: x.ds.due ? dmy(x.ds.due) : "no due date",
    due_note: x.risks.dueNote,
    recommendation: x.decision,
    status: x.status,
    issue: x.ds.issue,
    risk_score: x.risks.score,
    risk_band: x.risks.band,
    risk_model: x.risks.model,
    risk_ocr: x.risks.mOcr,
    risk_llm: x.risks.mLlm,
    ocr_note: x.risks.ocrNote,
    llm_note: x.risks.llmNote,
    ...(x.ds.modelSaid ? { model_said: x.ds.modelSaid } : {}),
  }));
  const count = (d: string) => rows.filter((x) => x.decision === d).length;
  const issueMap = new Map<string, { issue: string; count: number; chf: number }>();
  for (const r of rows) {
    if (r.decision !== "not_pay") continue;
    const key = r.failed ?? "document";
    const cur = issueMap.get(key) ?? { issue: r.ds.issue, count: 0, chf: 0 };
    cur.count += 1;
    cur.chf += r.chf;
    issueMap.set(key, cur);
  }
  const topIssues = [...issueMap.values()].sort((a, b) => b.count - a.count || b.chf - a.chf).slice(0, 5);
  return {
    ok: true,
    label: `Queried ${sourceLabel(S.source).toLowerCase()} · ${rows.length} ${rows.length === 1 ? "match" : "matches"}`,
    list: shown.map((r) => ({
      id: r.invoice_id,
      vendor: r.vendor,
      number: r.number,
      amount: r.amount,
      due: r.due,
      rec: r.recommendation === "pay" ? "pay" : "not_pay",
      status: r.status,
      issue: r.issue,
      riskScore: r.risk_score,
      riskBand: r.risk_band,
    })),
    result: {
      data_set: sourceLabel(S.source),
      count: rows.length,
      pay: count("pay"),
      not_pay: count("not_pay"),
      pay_chf: Math.round(rows.filter((x) => x.decision === "pay").reduce((s, x) => s + x.chf, 0)),
      not_pay_chf: Math.round(rows.filter((x) => x.decision === "not_pay").reduce((s, x) => s + x.chf, 0)),
      total_chf: Math.round(rows.reduce((s, x) => s + x.chf, 0)),
      high_risk_count: rows.filter((x) => x.risks.score >= 70).length,
      medium_risk_count: rows.filter((x) => x.risks.score >= 40 && x.risks.score < 70).length,
      low_risk_count: rows.filter((x) => x.risks.score < 40).length,
      overdue_count: rows.filter((x) => x.risks.overdue).length,
      top_issues: topIssues,
      due_month: dueMonth || null,
      min_risk: minRisk,
      shown: shown.length,
      shown_to_user_as_list: true,
      note: "The user sees these rows as interactive cards. Summarize the Risk, Pay vs Don't pay CHF breakdown, top rule failures, and recommended first step.",
      invoices: shown.slice(0, 10).map((r) => ({
        invoice_id: r.invoice_id,
        vendor: r.vendor,
        number: r.number,
        amount: r.amount,
        recommendation: r.recommendation,
        issue: r.issue,
        risk_score: r.risk_score,
        risk_band: r.risk_band,
      })),
    },
  };
}

function searchAudit(a: Record<string, unknown>): ToolOutput {
  const S = getDataset();
  const inv = a.invoice_id ? resolveInvoice(a.invoice_id) : null;
  if (a.invoice_id && !inv) return unknownInvoice(a.invoice_id);
  const words = str(a.query).toLowerCase().split(/\s+/).filter(Boolean);
  const all = S.log
    .filter((e) => !inv || e.id === inv.id)
    .map((e) => ({ when: e.t.slice(0, 16).replace("T", " "), invoice_id: e.id, what: describe(e) }))
    .filter((e) => words.every((w) => `${e.what} ${e.invoice_id}`.toLowerCase().includes(w)))
    .reverse();
  return {
    ok: true,
    label: `Searched this session’s log · ${all.length} ${all.length === 1 ? "entry" : "entries"}`,
    result: { count: all.length, note: "Only what was done in this session is logged.", newest_first: all.slice(0, 12) },
  };
}

/* ---------- ui ---------- */

const STATIC_ROUTES: Record<Exclude<PageName, "invoice">, string> = {
  inbox: routes.inbox,
  overview: routes.overview,
  vendors: routes.vendors,
  audit: routes.audit,
  accuracy: routes.accuracy,
  settings: routes.settings,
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

async function openInvoice(env: ToolEnv, inv: DocRow) {
  if (openId() === inv.id) return true;
  env.push(routes.invoice(inv.id));
  return !!(await whenScreen(`invoice:${inv.id}`));
}

/** Selects a field on the open invoice: marked on the page and in the field list. */
function pointAt(field: DocField) {
  currentScreen()?.handle?.({ field });
}

async function navigate(a: Record<string, unknown>, env: ToolEnv): Promise<ToolOutput> {
  const page = str(a.page) as PageName;
  if (!PAGES.includes(page)) return fail(`Unknown page "${page}". Pages: ${PAGES.join(", ")}.`, "Couldn’t open that page");

  const set = str(a.data_set);
  let switched = "";
  if ((set === "train" || set === "test") && set !== getDataset().source) {
    datasetActions.setSource(set);
    switched = ` · ${sourceLabel(set)}`;
  }

  if (page === "invoice") {
    const inv = resolveInvoice(a.invoice_id);
    if (!inv) return unknownInvoice(a.invoice_id);
    if (!(await openInvoice(env, inv))) return fail("The page did not open in time.", "Couldn’t open the page");
    return { ok: true, label: `Opened ${nameOf(inv)}`, result: { ok: true, now_showing: nameOf(inv), invoice_id: inv.id } };
  }

  const href = STATIC_ROUTES[page];
  if (!(await go(env, href))) return fail("The page did not open in time.", "Couldn’t open the page");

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
    const label = now?.id === "inbox" ? `Showing ${now.label}` : `Opened Inbox${switched}`;
    return { ok: true, label, result: { ok: true, data_set: sourceLabel(getDataset().source), now_showing: now?.label ?? "Inbox", state: now?.snapshot() } };
  }
  return { ok: true, label: `Opened ${pageName(href)}${switched}`, result: { ok: true, data_set: sourceLabel(getDataset().source), now_showing: pageName(href) } };
}

async function showOnInvoice(a: Record<string, unknown>, env: ToolEnv): Promise<ToolOutput> {
  const inv = resolveInvoice(a.invoice_id);
  if (!inv) return a.invoice_id ? unknownInvoice(a.invoice_id) : fail("No invoice is open. Pass invoice_id.", "No invoice is open");
  if (!(await openInvoice(env, inv))) return fail("The invoice page did not open in time.", "Couldn’t open the invoice");

  const done: string[] = [];
  const cmd: Record<string, unknown> = {};
  const panel = str(a.panel);
  if (panel === "checks" || panel === "fields") {
    cmd.panel = panel;
    done.push(panel === "checks" ? "checks" : "extracted fields");
  }
  const look = str(a.document_view);
  if (look === "page" || look === "photo" || look === "standard") {
    cmd.document_view = look;
    done.push(look === "standard" ? "standardized view" : look === "photo" ? "photo" : "page as read");
  }
  const packed = str(a.invoice_id).toLowerCase();
  const field = str(a.field) || FIELD_KEYS.find((k) => new RegExp(`\\b${k}\\b`).test(packed)) || "";
  if (field) {
    if (!isField(field)) return fail(`Unknown field "${field}". Fields: ${FIELD_KEYS.join(", ")}.`, "Couldn’t find that field");
    cmd.field = field;
    done.unshift(`${FIELD_LABEL[field]} selected`);
  }
  if (!done.length) return { ok: true, label: `Opened ${nameOf(inv)}`, result: { ok: true, now_showing: nameOf(inv) } };
  currentScreen()?.handle?.(cmd);
  const text = done.join(", ");
  return { ok: true, label: text.charAt(0).toUpperCase() + text.slice(1) + ` · ${inv.vendor}`, result: { ok: true, showing: done } };
}

/** Runs a read or ui tool. */
export async function runTool(call: ToolCall, env: ToolEnv): Promise<ToolOutput> {
  const a = call.args;
  switch (call.name) {
    case "get_invoice": {
      const inv = resolveInvoice(a.invoice_id);
      const v = inv && viewById(inv.id);
      if (!inv || !v) return unknownInvoice(a.invoice_id);
      return { ok: true, label: `Read ${nameOf(inv)}`, result: invoiceFacts(inv, v) };
    }
    case "find_invoices":
      return findInvoices(a);
    case "search_audit_log":
      return searchAudit(a);
    case "open_page":
      return navigate(a, env);
    case "show_on_invoice":
      return showOnInvoice(a, env);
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
}

type Plan =
  | { refuse: string }
  | {
      proposal: Proposal;
      apply: () => unknown;
      /** For a single invoice: shown to the user before they are asked to approve. */
      show?: { invoice: DocRow; field?: DocField };
    };

/** Opens the invoice a proposal is about, so the user decides with the document in front of them. */
export async function showForProposal(show: { invoice: DocRow; field?: DocField }, env: ToolEnv) {
  if (!(await openInvoice(env, show.invoice))) return;
  if (show.field) pointAt(show.field);
}

const refuse = (message: string): Plan => ({ refuse: message });
/** What following the recommendation means for an invoice. */
const recommended = (x: DocRow): DocDecision => (x.decision === "pay" ? "released" : "blocked");

const openLeft = () => {
  const n = rowsOf(getDataset()).filter((x) => x.status === "open").length;
  return `${n} ${n === 1 ? "invoice is" : "invoices are"} still open.`;
};

function planDecision(a: Record<string, unknown>): Plan {
  const action = str(a.action);
  if (action !== "release" && action !== "block" && action !== "reopen") return refuse('action must be "release", "block" or "reopen".');
  const refs: unknown[] = Array.isArray(a.invoice_ids) ? a.invoice_ids : a.invoice_ids ? [a.invoice_ids] : a.invoice_id ? [a.invoice_id] : [];
  if (!refs.length) {
    const cur = resolveInvoice("");
    if (cur) refs.push(cur.id);
  }
  if (!refs.length) return refuse("Pass invoice_ids, or ask the user which invoice they mean.");
  if (refs.length > BULK_MAX) return refuse(`At most ${BULK_MAX} invoices at once.`);
  const invs: DocRow[] = [];
  for (const r of refs) {
    const inv = resolveInvoice(r);
    if (!inv) return refuse(`No invoice matches "${str(r)}".`);
    if (!invs.some((x) => x.id === inv.id)) invs.push(inv);
  }

  if (action === "reopen") {
    const open = invs.filter((x) => x.status === "open");
    if (open.length) return refuse(`${open.map((x) => x.id).join(", ")} ${open.length === 1 ? "is" : "are"} already open.`);
    return {
      proposal: {
        title: invs.length === 1 ? `Reopen ${invs[0].vendor}` : `Reopen ${invs.length} invoices`,
        rows: invs.map((x) => ({ k: nameOf(x), v: x.status === "released" ? "Released" : "Blocked" })),
        notes: ["The decision is taken back and the invoice is open again. The reopen is logged."],
        cta: invs.length === 1 ? "Reopen" : `Reopen ${invs.length} invoices`,
        danger: false,
      },
      show: invs.length === 1 ? { invoice: invs[0] } : undefined,
      apply: () => {
        invs.forEach((x) => datasetActions.decide(x.id, null));
        return { approved: true, done: invs.map((x) => ({ invoice_id: x.id, outcome: "reopened" })), tell_user: `Reopened ${invs.length === 1 ? nameOf(invs[0]) : `${invs.length} invoices`}. ${openLeft()}` };
      },
    };
  }

  const closed = invs.filter((x) => x.status !== "open");
  if (closed.length)
    return refuse(`${closed.map((x) => `${x.id} is already ${x.status}`).join("; ")}. Reopen it first (propose_decision with action reopen).`);

  const dec: DocDecision = action === "release" ? "released" : "blocked";
  const against = invs.filter((x) => recommended(x) !== dec);
  if (against.length && invs.length > 1)
    return refuse(`${against.map((x) => `${x.id} is recommended "${x.decision}"`).join("; ")}. Going against a recommendation is done one invoice at a time.`);

  const verb = action === "release" ? "Release" : "Block";
  const tone = action === "release" ? "pay" : "stop";

  if (invs.length > 1) {
    const total = invs.reduce((s, x) => s + x.chf, 0);
    const SHOW = 6;
    return {
      proposal: {
        title: `${verb} ${invs.length} invoices`,
        rows: [
          ...invs.slice(0, SHOW).map((x) => ({ k: nameOf(x), v: amountOf(x) })),
          ...(invs.length > SHOW ? [{ k: `and ${invs.length - SHOW} more`, v: "" }] : []),
          { k: "Total", v: `CHF ${fmt(total)}`, tone },
        ],
        notes: [action === "release" ? "All of them are recommended Pay." : "All of them are recommended Don’t pay."],
        cta: `${verb} ${invs.length} invoices`,
        danger: action === "block",
      },
      apply: () => {
        const S = getDataset();
        const open = invs.filter((x) => !S.dec[x.id]);
        open.forEach((x) => datasetActions.decide(x.id, dec, dec));
        return {
          approved: true,
          done: open.map((x) => ({ invoice_id: x.id, outcome: dec })),
          tell_user: `${action === "release" ? "Released" : "Blocked"} ${open.length} invoices. ${openLeft()}`,
        };
      },
    };
  }

  const inv = invs[0];
  const v = viewById(inv.id);
  const override = against.length > 0;
  const notes: string[] = [];
  if (override) notes.push(`This goes against the recommendation (${REC_WORD[recOf(inv)]}). It is logged as such.`);
  else if (action === "release" && v?.failing.length) notes.push(`Follows the recommendation, but ${v.failing.length} ${v.failing.length === 1 ? "check fails" : "checks fail"}.`);
  else notes.push(action === "release" ? "Follows the recommendation: every check passes." : "Follows the recommendation.");
  if (v?.split === "test" && !v.rechecked) notes.push("Test set: the recommendation is the model’s answer, not a known one.");

  return {
    proposal: {
      title: `${verb} ${inv.vendor}`,
      rows: [
        { k: "Invoice", v: inv.number },
        { k: "Amount", v: amountOf(inv) },
        { k: "Recommendation", v: REC_WORD[recOf(inv)], tone: inv.decision === "pay" ? "pay" : "stop" },
        ...(v?.failing ?? []).map((c) => ({ k: "Failed check", v: `${c.label}: ${c.detail}`, tone: "stop" as const })),
      ],
      notes,
      cta: action === "release" ? (override ? "Release anyway" : "Release payment") : override ? "Block anyway" : "Block & flag",
      danger: action === "block" || override,
    },
    show: { invoice: inv },
    apply: () => {
      const now = rowById(inv.id);
      if (!now || now.status !== "open") return { approved: false, error: `${inv.id} was decided in the meantime.` };
      const rec = recommended(now);
      datasetActions.decide(inv.id, dec, rec);
      return {
        approved: true,
        done: [{ invoice_id: inv.id, outcome: dec }],
        tell_user: `${action === "release" ? "Released" : "Blocked"} ${nameOf(inv)}${rec !== dec ? ", against the recommendation" : ""}. ${openLeft()}`,
      };
    },
  };
}

function planCorrection(a: Record<string, unknown>): Plan {
  const inv = resolveInvoice(a.invoice_id);
  if (!inv) return refuse(`No invoice matches "${str(a.invoice_id) || "(none given)"}".`);
  const key = str(a.field);
  if (!isField(key)) return refuse(`Unknown field "${key}". Fields: ${FIELD_KEYS.join(", ")}.`);
  if (inv.status !== "open") return refuse(`${inv.id} is already ${inv.status}. Reopen it before changing a field.`);
  const v = viewById(inv.id);
  if (!v) return refuse(`No invoice matches "${inv.id}".`);
  const res = parseField(key, str(a.value));
  if ("err" in res) return refuse(res.err);
  const label = FIELD_LABEL[key];
  if (res.v === v.flat[key]) return refuse(`${label} already reads ${showField(key, res.v)}. Nothing to change.`);

  return {
    proposal: {
      title: `Correct ${label.toLowerCase()} on ${inv.vendor}`,
      rows: [
        { k: "Invoice", v: inv.number },
        { k: "Now", v: showField(key, v.flat[key]) },
        { k: "Change to", v: res.v == null ? "Not on the invoice" : showField(key, res.v), tone: "review" },
        ...(v.diffs.includes(key) ? [{ k: "The model read", v: showField(key, v.model[key]) }] : []),
      ],
      notes: ["The six checks run again with the new value and the recommendation follows them. The change is logged."],
      cta: "Apply correction",
      danger: false,
    },
    show: { invoice: inv, field: key },
    apply: () => {
      const now = viewById(inv.id);
      if (!now) return { approved: false, error: "Invoice not found." };
      datasetActions.setField(inv.id, key, res.v, now.base[key]);
      const after = viewById(inv.id)!;
      const bad = after.failing.map((c) => c.label);
      return {
        approved: true,
        field: key,
        value: showField(key, res.v),
        recommendation_now: after.decision,
        failed_checks_now: bad,
        tell_user: `Corrected the ${label.toLowerCase()} to ${showField(key, res.v)}. The checks ran again: ${bad.length ? `still failing: ${bad.join(", ")}` : "all pass"}. The recommendation is ${REC_WORD[after.decision]}.`,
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
