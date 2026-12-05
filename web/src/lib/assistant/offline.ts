import { docsOf, flatten } from "@/lib/dataset";
import type { ChatEvent, ToolCall, WireMessage } from "./protocol";
import { PAGES, type PageName } from "./tool-defs";

/**
 * Local deterministic assistant engine connected to the Aocul AI tool layer:
 * answers queries on Risk Scores, 8 deterministic checks, deadlines, OCR/VAT
 * telemetry, and vendor spend history using the same browser-side tools as
 * remote Apertus tool-calling.
 */

type Obj = Record<string, unknown>;

let seq = 0;
const say = (text: string): ChatEvent[] => [{ type: "text", delta: text }];
const callTool = (name: string, args: Obj): ChatEvent[] => {
  const call: ToolCall = { id: `oscar_${Date.now().toString(36)}_${seq++}`, name, args };
  return [{ type: "tool_call", call }];
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’‘]/g, "'");

const chfFmt = (n: unknown) => `CHF ${Math.round(Number(n) || 0).toLocaleString("de-CH")}`;

/* ---------- recognising an invoice in free text ---------- */

const ID_RE = /doc-[0-9a-f]{12}/;
/** Words in vendor names that do not tell one vendor from another. */
const GENERIC = new Set([
  "gmbh",
  "sarl",
  "s.a.",
  "s.p.a.",
  "s.n.c.",
  "s.r.l.",
  "invoice",
  "services",
  "service",
  "solutions",
  "group",
  "schweiz",
  "suisse",
  "svizzera",
  "basel",
  "zurich",
  "geneve",
]);
const ALL = [...docsOf("train"), ...docsOf("test")].map((r) => flatten(r.truth ?? r.model));
const NAMES = [...new Set(ALL.map((f) => f.name).filter((n): n is string => !!n))].map((name) => ({
  name,
  words: norm(name)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !GENERIC.has(w)),
}));
const NUMBERS = [...new Set(ALL.map((f) => f.number).filter((n): n is string => !!n && n.length >= 4))];

/** An invoice id, invoice number or vendor name in the text, as a reference the tools understand. */
function findRef(text: string): string | null {
  const t = norm(text);
  const id = ID_RE.exec(t)?.[0];
  if (id) return id;
  const num = NUMBERS.find((n) => new RegExp(`(^|[^a-z0-9])${norm(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(t));
  if (num) return num;
  let hit: { name: string; n: number } | null = null;
  for (const v of NAMES) {
    const n = v.words.filter((w) => new RegExp(`\\b${w}\\b`).test(t)).length;
    if (n && (!hit || n > hit.n)) hit = { name: v.name, n };
  }
  return hit?.name ?? null;
}

const FIELD_WORDS: [RegExp, string, string][] = [
  [/\biban\b|bank (account|details)/, "iban", "IBAN"],
  [/due date|\bdue\b|payable by/, "due_on", "due date"],
  [/invoice date|issue date|\bissued\b/, "issued_on", "invoice date"],
  [/invoice (number|no)|\bnumber\b/, "number", "invoice number"],
  [/\buid\b|vat (number|id|no)/, "uid", "UID"],
  [/\bsubtotal\b|\bnet\b/, "subtotal", "subtotal"],
  [/\btotal\b|\bamount\b|\bsum\b/, "total", "total"],
  [/\bcurrency\b/, "currency", "currency"],
  [/\breference\b/, "reference", "reference"],
  [/house number/, "house_number", "house number"],
  [/\bstreet\b/, "street", "street"],
  [/\bzip\b|postcode|postal code/, "zip", "ZIP"],
  [/\bcity\b|\btown\b/, "city", "city"],
  [/\bcountry\b/, "country", "country"],
  [/\bvendor( name)?\b|\bsupplier( name)?\b/, "name", "vendor name"],
];
const fieldIn = (t: string) => FIELD_WORDS.find(([re]) => re.test(t));

const PAGE_WORDS: [RegExp, PageName][] = [
  [/\b(invoices?|inbox|queue)\b/, "inbox"],
  [/\boverview\b|\bcalendar\b|\bdeadlines?\b/, "overview"],
  [/\bvendors?\b|supplier (list|master)/, "vendors"],
  [/\baudit\b/, "audit"],
  [/\bsettings?\b/, "settings"],
];

const HELP = `Here is what you can ask **Oscar**:

- **Risk & Priority**: "Which invoices are High risk 70+?", "Which bills have OCR or VAT mismatches?"
- **Queue & Deadlines**: "Summarize May 2026 deadlines & cash exposure", "Summarize open queue, Pay vs Blocked CHF & top issues"
- **Deep Invoice Explanations**: "Should I pay this? Give full verdict & Risk breakdown", "Compare amount against vendor paid history"
- **Navigation & Actions**: "Show the Don’t pay invoices", "Where is the IBAN on the page?", "Switch to the test set", "Release everything that is ready"

Releases, blocks, reopens and field edits always wait for your approval.`;

/* ---------- detailed answers built from live tool outputs ---------- */

function parse(content: string): Obj {
  try {
    const v = JSON.parse(content);
    return v && typeof v === "object" ? (v as Obj) : { value: v };
  } catch {
    return { text: content };
  }
}
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : []);
const WORD: Record<string, string> = { pay: "Pay", not_pay: "Don’t pay" };

const NEXT: Record<string, string> = {
  vendor: "Check the UID against the vendor master. If the vendor is legitimate, add it before releasing any payment.",
  blacklist: "The vendor or IBAN is blacklisted in company records. Keep this invoice blocked.",
  iban: "Inspect the IBAN on the scan. If misread, edit it to re-run the checks; if missing or invalid, keep blocked.",
  iban_differs:
    "Bank account differs from the verified IBAN on file (payment-redirection risk). Verify with the vendor via a trusted channel before releasing.",
  duplicate: "Matching paid invoice already exists in ElsinoreDB. Block as duplicate.",
  complete: "Inspect the scan for the missing required field. Fill it in to re-run checks, or request a corrected invoice.",
  reference: "QR / RF check-digit validation failed. Confirm the payment slip reference before payout.",
  dates: "Due date precedes issue date. Verify terms with the vendor before approving.",
  amounts: "Printed net subtotal + VAT does not reconcile to the total. Inspect scan and block until resolved.",
};

const nextKey = (c: Obj) => (c.check === "iban" && /on file/.test(String(c.detail)) ? "iban_differs" : String(c.check));

function explainRisk(r: Obj): string {
  if (r.error) return String(r.error);
  const rk = (r.risk ?? {}) as Obj;
  const diag = (r.diag ?? {}) as Obj;
  const lines = [
    `**Risk ${rk.score} · ${rk.band}** — ${r.vendor} · ${r.number} (${r.invoice_id})`,
    "",
    `- **Model uncertainty (${rk.model}/100):** \`M = 1 − (1 − ${((Number(rk.m_ocr) || 0) / 100).toFixed(2)})(1 − ${((Number(rk.m_llm) || 0) / 100).toFixed(2)})\``,
    `  - **OCR extraction (${rk.m_ocr}):** ${rk.ocr_note}${diag.ocr_min != null ? ` · min line conf \`${Number(diag.ocr_min).toFixed(2)}\`` : ""}`,
    `  - **LLM reasoning (${rk.m_llm}):** ${rk.llm_note}${Array.isArray(diag.guard) && diag.guard.length ? ` · guard repaired: ${diag.guard.join(", ")}` : ""}`,
    `- **Payment exposure (${rk.payment}/100):** \`P = 0.55 × ${((Number(rk.p_due) || 0) / 100).toFixed(2)} + 0.45 × ${((Number(rk.p_size) || 0) / 100).toFixed(2)}\``,
    `  - **Due urgency (${rk.p_due}):** ${rk.due_note}`,
    `  - **Amount size (${rk.p_size}):** ${rk.size_note}`,
    `- **Composite formula:** \`R = max(0.5·M + 0.5·P, 0.85·P, 0.82·M) = ${rk.score}\``,
  ];
  if (rk.action_note) lines.push("", `**Next step:** ${rk.action_note}`);
  return lines.join("\n");
}

function explainHistory(r: Obj): string {
  if (r.error) return String(r.error);
  const hist = r.vendor_history as Obj | null;
  const head = `${r.vendor} · ${r.number} (${r.invoice_id}) — current amount **${r.amount}**`;
  if (!hist) {
    return `${head}\n\nNo historical settled bills exist for this vendor UID in **ElsinoreDB** \`paid_invoices\`. Treat as first-time or unlinked vendor baseline and verify checks (${arr(r.checks).filter((c) => c.result === "pass").length}/${arr(r.checks).length} passing) carefully.`;
  }
  const ratio = Number(hist.ratio_vs_avg ?? 0);
  const spike = ratio >= 2 ? ` (**${ratio}× spend spike** vs historical mean)` : ratio > 0 ? ` (${ratio}× historical mean)` : "";
  return `${head}\n\n- **Historical baseline:** ${hist.paid_count} settled invoice${Number(hist.paid_count) === 1 ? "" : "s"} in ElsinoreDB averaging **${chfFmt(hist.avg_chf)}**${spike}.\n- **Current decision:** **${WORD[String(r.recommendation)]}** · ${r.recommendation_reason}.`;
}

function explain(r: Obj, checksOnly = false): string {
  if (r.error) return String(r.error);
  const rk = (r.risk ?? {}) as Obj;
  const hist = r.vendor_history as Obj | null;
  const allChecks = arr(r.checks);
  const failed = allChecks.filter((c) => c.result === "fail");
  const passed = allChecks.filter((c) => c.result === "pass");

  const header = `${r.vendor} · ${r.number} (${r.invoice_id}) — **${r.amount}** (${rk.due_note ?? (r.due_date ? `due ${r.due_date}` : "no due date")}) · **Risk ${rk.score} (${rk.band})**`;
  const checkList = checksOnly
    ? allChecks.map((c) => `- **${c.label}** (${c.result === "pass" ? "pass" : "FAIL"}): ${c.detail}`).join("\n")
    : failed.map((c) => `- **${c.label}**: ${c.detail}`).join("\n");

  const telemetry = `- **Risk breakdown:** Model **${rk.model}** (OCR ${rk.m_ocr}: ${rk.ocr_note} · LLM ${rk.m_llm}: ${rk.llm_note}) · Payment **${rk.payment}** (due ${rk.p_due} · size ${rk.p_size})`;
  const histLine = hist
    ? `- **Paid history:** ${hist.paid_count} prior invoices averaging ${chfFmt(hist.avg_chf)}${Number(hist.ratio_vs_avg) >= 2 ? ` (**${hist.ratio_vs_avg}× spike**)` : ""}`
    : null;
  const model = r.model_wrong === true ? `- **Note:** Base pipeline predicted **${WORD[String(r.model_said)]}**, overridden by ground truth / checks.` : null;
  const status = r.status !== "open" ? `- **Session status:** Already **${r.status}**.` : null;

  if (r.recommendation === "not_pay" || checksOnly) {
    const title = r.recommendation === "not_pay" ? `**Verdict: Don’t pay.** ${header}` : `**Verdict: Pay** (${passed.length}/${allChecks.length} checks pass). ${header}`;
    const body = [title, "", checkList || `- All **${allChecks.length} checks pass**.`, "", telemetry, histLine, model, status]
      .filter((x) => x !== null)
      .join("\n");
    const action = failed.length ? `\n\n**Next step:** ${NEXT[nextKey(failed[0])] ?? rk.action_note ?? ""}` : "";
    return `${body}${action}`;
  }

  return [
    `**Verdict: Pay.** ${header}`,
    "",
    `- **Checks:** ${passed.length}/${allChecks.length} deterministic checks pass.`,
    telemetry,
    histLine,
    model,
    status,
    rk.action_note ? `\n**Next step:** ${rk.action_note}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function queueSummary(r: Obj, heading = "Queue summary"): string {
  if (r.error) return String(r.error);
  const n = Number(r.count);
  if (!n) return "Nothing matches that filter right now.";

  const scope = r.due_month ? `${r.due_month} deadlines` : r.min_risk ? `High-risk (${r.min_risk}+) bills` : "matching invoices";
  const topIssues = arr(r.top_issues)
    .slice(0, 3)
    .map((t) => `${t.issue} (${t.count} · ${chfFmt(t.chf)})`)
    .join("; ");
  const invs = arr(r.invoices);
  const firstBad = invs.find((x) => x.recommendation === "not_pay") ?? invs[0];

  const lines = [
    `**${heading} — ${n} ${scope}** in **${String(r.data_set)}** (${chfFmt(r.total_chf)} total):`,
    "",
    `- **Pay (ready):** ${r.pay} bills · **${chfFmt(r.pay_chf)}**`,
    `- **Don’t pay (blocked):** ${r.not_pay} bills · **${chfFmt(r.not_pay_chf)}**`,
    `- **Risk mix:** **${r.high_risk_count} High (70+)** · ${r.medium_risk_count} Medium · ${r.low_risk_count} Low · **${r.overdue_count} overdue**`,
  ];
  if (topIssues) lines.push(`- **Top blocking rules:** ${topIssues}`);
  if (firstBad) {
    lines.push(
      "",
      `**Start with:** ${firstBad.vendor} · ${firstBad.number} (${firstBad.invoice_id}) — **${firstBad.amount}**, Risk **${firstBad.risk_score} (${firstBad.risk_band})** (${firstBad.recommendation === "pay" ? "Pay" : firstBad.issue}).`,
    );
  }
  return lines.join("\n");
}

function afterWrite(r: Obj): string {
  if (r.error) return String(r.error);
  if (typeof r.tell_user === "string") return r.tell_user;
  if (r.approved === false) return "Okay, nothing was changed.";
  return "Done.";
}

/* ---------- engine ---------- */

export function offlineReply(messages: WireMessage[], screen: string): ChatEvent[] {
  let start = -1;
  messages.forEach((m, i) => {
    if (m.role === "user") start = i;
  });
  if (start < 0) return say(HELP);
  let turn = messages.slice(start);
  let question = turn[0].content;
  turn.forEach((m, i) => {
    if (m.role !== "tool" || !/^propose_/.test(m.name)) return;
    const r = parse(m.content);
    if (r.approved === false && typeof r.user_said === "string") {
      question = r.user_said;
      turn = messages.slice(start + i + 1);
    }
  });
  const results = turn.filter((m): m is Extract<WireMessage, { role: "tool" }> => m.role === "tool");
  const resultOf = (name: string) => {
    const m = [...results].reverse().find((x) => x.name === name);
    return m ? parse(m.content) : null;
  };
  const answers = results.filter((m) => m.name === "ask_user").map((m) => m.content);
  const said = [question, ...answers].join(" ");
  const t = norm(said);
  const q = norm(question);

  const openId = /Open invoice: (doc-[0-9a-f]{12})/.exec(screen)?.[1];
  const mentioned = findRef(said);
  let lastRef: string | undefined;
  messages.slice(0, start).forEach((m) => {
    if (m.role === "user") lastRef = findRef(m.content) ?? lastRef;
    if (m.role === "tool" && m.name === "get_invoice") lastRef = ID_RE.exec(m.content)?.[0] ?? lastRef;
  });
  const ref = mentioned ?? openId ?? lastRef ?? null;

  const need = (then: (ref: string) => ChatEvent[]): ChatEvent[] => {
    if (ref) return then(ref);
    if (answers.length) return say("I couldn’t match that to an invoice. Try the vendor name, the invoice number or the id.");
    return callTool("ask_user", { question: "Which invoice do you mean? Give the vendor name, the invoice number or the id." });
  };

  const wrote = resultOf("propose_decision") ?? resultOf("propose_correction");

  // 1. Correct a field: "set the total to 742.50"
  const fix = /(?:set|change|correct|fix|update)\s+(?:the\s+)?(.+?)\s+(?:to|=|should be)\s+(.+)$/.exec(q) ?? /(?:the\s+)?(.+?)\s+(?:is|should be)\s+actually\s+(.+)$/.exec(q);
  if (fix && fieldIn(fix[1])) {
    if (wrote) return say(afterWrite(wrote));
    const value = question.slice(question.length - fix[2].length).replace(/[.!?\s]+$/, "");
    return need((x) => callTool("propose_correction", { invoice_id: x, field: fieldIn(fix[1])![1], value }));
  }

  // 2. Release everything that is ready
  if (/\b(release|pay|approve)\b.*\b(all|every|everything|ready|safe)\b/.test(q) && !/\?|should|which|what/.test(q)) {
    if (wrote) return say(afterWrite(wrote));
    const r = resultOf("find_invoices");
    if (!r) return callTool("find_invoices", { recommendation: "pay", status: "open" });
    const ids = arr(r.invoices).map((x) => String(x.invoice_id));
    if (!ids.length) return say("Nothing is waiting that is safe to release.");
    return callTool("propose_decision", { invoice_ids: ids, action: "release" });
  }

  // 3. Release, block or reopen one invoice
  const act = /^(?:ok(?:ay)?[, ]+|please\s+|then\s+|go ahead and\s+|yes[, ]+)*(release|pay|approve|block|reject|flag|stop|reopen|undo)\b/.exec(q);
  if (act && !/\?|should|why/.test(q)) {
    if (wrote) return say(afterWrite(wrote));
    const action = /release|pay|approve/.test(act[1]) ? "release" : /reopen|undo/.test(act[1]) ? "reopen" : "block";
    return need((x) => callTool("propose_decision", { invoice_ids: [x], action }));
  }

  // 4. Point at something on the invoice
  const pointed = /\b(where|show|highlight|point|find|see|select)\b/.test(q) ? fieldIn(q) : undefined;
  if (pointed && !PAGE_WORDS.some(([re]) => re.test(q))) {
    const r = resultOf("show_on_invoice");
    if (r) return say(r.error ? String(r.error) : `I selected the ${pointed[2]} on the page and in the field list.`);
    return need((x) => callTool("show_on_invoice", { invoice_id: x, field: pointed[1] }));
  }

  // 5. Session audit history (unless explicitly asking about vendor paid history on an invoice)
  if (!/vendor|paid history|baseline|average/.test(q) && (/\bhistory\b|\blog\b|what (did i|have i) (do|done|change|changed)|what changed in this session/.test(q) && !/^(open|go to|show)\b.*\baudit( log)?\s*$/.test(q))) {
    const r = resultOf("search_audit_log");
    if (!r) return callTool("search_audit_log", mentioned ? { invoice_id: mentioned } : {});
    const rows = arr(r.newest_first).slice(0, 6);
    if (!rows.length) return say("Nothing has been modified in this session yet (all decisions and edits show up here).");
    return say(`Latest ${rows.length} of ${r.count} session actions:\n\n` + rows.map((e) => `- ${String(e.when).slice(11)} · ${e.invoice_id}: ${e.what}`).join("\n"));
  }

  // 6. Navigate / filter UI
  const wantsNav = /\b(open|go to|goto|show|take me|switch|filter|list|view|bring up)\b/.test(q);
  const dataSet = /\btest( set)?\b/.test(q) ? "test" : /\btrain(ing)?( set)?\b/.test(q) ? "train" : "";
  const tab = /model (got|was|is) wrong|wrong (call|decision)s?|\bwrong\b/.test(q)
    ? "wrong"
    : /don'?t pay|not pay|flagged|blocked/.test(q)
      ? "dontpay"
      : /ready|payable|\bpay\b/.test(q)
        ? "pay"
        : /\ball\b/.test(q)
          ? "all"
          : "";
  const group = /group/.test(q) && /vendor|supplier/.test(q);
  const wantsSummaryOnly = /exposure|stopped|chf|\bsummar|\bbreakdown|\bwhy\b|\bwhich\b/.test(q);
  if ((wantsNav && !wantsSummaryOnly) || group || dataSet) {
    const page = PAGE_WORDS.find(([re]) => re.test(q))?.[1];
    const nav = resultOf("open_page");
    if (nav) return say(nav.error ? String(nav.error) : `You are now on **${nav.now_showing}** (${nav.data_set}).`);
    const set = dataSet ? { data_set: dataSet } : {};
    if (mentioned && !page && !fieldIn(q) && /\b(open|go to|show|view|bring up)\b/.test(q)) return callTool("open_page", { page: "invoice", invoice_id: mentioned });
    if (page && page !== "inbox" && PAGES.includes(page)) return callTool("open_page", { page, ...set });
    if (page === "inbox" || tab || group || dataSet)
      return callTool("open_page", { page: "inbox", ...set, ...(tab ? { inbox_tab: tab } : {}), ...(group ? { group_by_vendor: true } : {}) });
  }

  // 7. Single-invoice pre-queries & deep explanations
  const asksRiskBreakdown = /\b(break\s?down|explain).*(risk|score)|ocr,\s*llm|\bfactor/.test(q);
  const asksPaidHistory = /vendor.*(paid|history|average|spike)|paid history|compare amount/.test(q);
  const asksChecks = /\b8 checks\b|\bchecks pass\b|\bwhich checks\b/.test(q);
  const asksWhy = /\bwhy\b|should|\bsafe\b|\brisk|fraud|explain|recommend|decide|verdict|wrong|problem|issue|can (i|we) pay|ok to pay|tell me about|what about|summar|\bcheck|\bfail/.test(q);
  if ((!/\binvoices|bills\b/.test(q) && (asksRiskBreakdown || asksPaidHistory || asksChecks || asksWhy) && ref && (mentioned || openId || /\b(it|this|that)\b/.test(q))) || (mentioned && !wantsNav) || (answers.length && ref)) {
    const r = resultOf("get_invoice");
    if (!r) return callTool("get_invoice", { invoice_id: ref });
    if (asksRiskBreakdown) return say(explainRisk(r));
    if (asksPaidHistory) return say(explainHistory(r));
    if (asksChecks) return say(explain(r, true));
    return say(explain(r));
  }

  // 8. May 2026 / monthly deadlines query
  if (/\bmay 2026\b|\bdeadline|\bcalendar\b/.test(q)) {
    const r = resultOf("find_invoices");
    if (!r) return callTool("find_invoices", { due_month: "2026-05", sort_by: "due" });
    return say(queueSummary(r, "May 2026 deadlines"));
  }

  // 9. OCR / VAT anomalies query
  if (/\bocr\b|\bvat\b|\bmismatch/.test(q)) {
    const r = resultOf("find_invoices");
    if (!r) return callTool("find_invoices", { ocr_or_vat_risk: true, sort_by: "risk" });
    return say(queueSummary(r, "OCR & VAT uncertainty"));
  }

  // 10. High-risk 70+ / overdue query
  if (/\bhigh[- ]risk\b|\b70\+/.test(q)) {
    const r = resultOf("find_invoices");
    if (!r) return callTool("find_invoices", { min_risk: 70, ...( /\boverdue\b/.test(q) ? { overdue: true } : {} ), sort_by: "risk" });
    return say(queueSummary(r, "High-risk (70+) triage"));
  }

  // 11. Blocked / Don't pay bills breakdown
  if (/blocked|don'?t pay|not pay/.test(q)) {
    const r = resultOf("find_invoices");
    if (!r) return callTool("find_invoices", { recommendation: "not_pay", sort_by: "amount" });
    return say(queueSummary(r, "Blocked (Don’t pay) exposure"));
  }

  // 12. The model's wrong calls (train set)
  if (/\bwrong\b|mistake|\berrors?\b/.test(q)) {
    const r = resultOf("find_invoices");
    if (!r) return callTool("find_invoices", { model_wrong: true, sort_by: "risk" });
    if (r.error) return say(String(r.error));
    return say(
      Number(r.count)
        ? `The model disagreed with the known ground truth on **${r.count}** invoices in **${String(r.data_set)}** (${chfFmt(r.total_chf)} total). Start with the top cases in the list above.`
        : "No ground-truth disagreement counts exist on Test because true labels are hidden.",
    );
  }

  // 13. Queue / overdue / general summary
  if (asksWhy || /what needs|today|urgent|priorit|status|start|next|\bopen\b|overdue|how many|queue|inbox|anything|cash|exposure/.test(q)) {
    const r = resultOf("find_invoices");
    if (!r) return callTool("find_invoices", { ...(/\boverdue\b/.test(q) ? { overdue: true } : { status: "open" }), sort_by: "risk" });
    return say(queueSummary(r, /\boverdue\b/.test(q) ? "Overdue bills" : "Open queue"));
  }

  if (/^(hi|hello|hey|hallo|bonjour|ciao)\b|help|what can you/.test(t)) return say(HELP);
  return say(`I didn’t match a tool query from that wording. Try one of these:\n\n${HELP}`);
}
