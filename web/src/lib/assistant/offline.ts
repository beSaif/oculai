import { docsOf, flatten } from "@/lib/dataset";
import { MESSAGES } from "@/lib/i18n/messages";
import { translate, type Locale, type Vars } from "@/lib/i18n/core";
import type { ChatEvent, ToolCall, WireMessage } from "./protocol";
import { PAGES, type PageName } from "./tool-defs";

/**
 * Stands in for the model when no endpoint is configured (LLM_BASE_URL / LLM_NAME):
 * a small scripted engine that recognises the common requests and drives the same
 * tools through the same loop. It is not a language model, and the panel says so.
 * Facts come from tool results, never from here. The data set shown, the corrections
 * and the decisions live in the browser, so invoices are passed to the tools by id,
 * number or vendor name and the browser resolves them.
 *
 * Replies are written in the interface language the browser sends (`locale`). The requests it
 * recognises are English, plus the suggestion chips in German and French (mapped back below).
 */

type Obj = Record<string, unknown>;

/** The language of the reply being built. `offlineReply` is synchronous, so one request at a time sets it. */
let locale: Locale = "en";
const tr = (en: string, vars?: Vars) => translate(locale, en, vars);

/** The panel's suggestion chips, sent in the interface language: mapped back to the English the engine reads. */
const CHIPS = [
  "Should I pay this?",
  "Which checks fail?",
  "Where is the IBAN on the page?",
  "What is open?",
  "Show the Don’t pay invoices",
  "Release everything that is ready",
  "Which invoices did the model get wrong?",
  "Open the audit log",
];
const CHIP_EN = new Map<string, string>();
for (const loc of ["de", "fr"] as const) for (const en of CHIPS) if (MESSAGES[loc][en]) CHIP_EN.set(MESSAGES[loc][en].trim().toLowerCase(), en);
const toEnglish = (text: string) => CHIP_EN.get(text.trim().toLowerCase()) ?? text;

let seq = 0;
const say = (text: string): ChatEvent[] => [{ type: "text", delta: text }];
const callTool = (name: string, args: Obj): ChatEvent[] => {
  const call: ToolCall = { id: `demo_${Date.now().toString(36)}_${seq++}`, name, args };
  return [{ type: "tool_call", call }];
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’‘]/g, "'");

/* ---------- recognising an invoice in free text ---------- */

const ID_RE = /doc-[0-9a-f]{12}/;
/** Words in vendor names that do not tell one vendor from another. */
const GENERIC = new Set(["gmbh", "sarl", "s.a.", "s.p.a.", "s.n.c.", "s.r.l.", "invoice", "services", "service", "solutions", "group", "schweiz", "suisse", "svizzera", "basel", "zurich", "geneve"]);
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
  [/\binbox\b|\bqueue\b/, "inbox"],
  [/\bvendors?\b|supplier (list|master)/, "vendors"],
  [/\baudit\b/, "audit"],
  [/\baccuracy\b|\bevaluation\b|\bmetrics\b/, "accuracy"],
  [/\bsettings?\b/, "settings"],
];

const HELP_EN = `Here is what I can do in this tool:

- **Explain a recommendation**: "Why not pay doc-…?" or, on an invoice, "Should I pay this?"
- **Look through the data set**: "What is open?", "Which invoices did the model get wrong?"
- **Show things**: "Show the Don’t pay invoices", "Where is the IBAN?", "Switch to the test set", "Open the audit log"
- **Prepare actions for your approval**: "Release it", "Block it", "Reopen it", "Set the total to 742.50", "Release everything that is ready"

Releasing, blocking, reopening and corrections always wait for your click.`;
const help = () => tr(HELP_EN);

const OFFLINE_NOTE =
  "I’m running on scripted demo replies because no model endpoint is configured, so I only understand a set of common requests. Set LLM_BASE_URL, LLM_API_KEY and LLM_NAME to connect Apertus for free-form questions.";

/* ---------- answers built from tool results ---------- */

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
/** "in the train set" / "in the test set", from a data set name the browser sent in the interface language. */
const inSet = (name: unknown) => (String(name) === tr("Test set") || /test/i.test(String(name)) ? tr("in the test set") : tr("in the train set"));

const NEXT: Record<string, string> = {
  vendor: "Next step: check the UID against the vendor master. If the vendor is real, it has to be added before anything is paid.",
  blacklist: "The vendor or its IBAN is on the blacklist. Block it.",
  iban: "Next step: look for the IBAN on the page. If it is printed and was misread, correct it and the checks run again; if it is really missing or invalid, block it.",
  iban_differs:
    "A bank account that differs from the one on file is the usual pattern of payment-redirection fraud. Next step: compare the IBAN on the page; if it was read right, block it until the vendor confirms the change through a known channel.",
  reference: "Next step: compare the payment reference and IBAN with the page. If both were read right, the bank would reject the payment: ask the vendor for corrected payment details.",
  duplicate: "It was paid before. Block it as a duplicate.",
  complete: "Next step: look on the page for the missing value. If it is there, correct the field and the checks run again.",
  dates: "Next step: compare both dates with the page. A due date before the issue date is a misread or an altered invoice.",
  amounts: "Next step: compare subtotal, the VAT lines and total with the page. If they were read right, the total does not follow from them: block it.",
};

/** The IBAN check fails for a missing, an invalid or a changed IBAN; only a changed one is a fraud pattern. */
const nextKey = (c: Obj) => (c.check === "iban" && /on file/.test(String(c.detail)) ? "iban_differs" : String(c.check));

function explain(r: Obj): string {
  if (r.error) return String(r.error);
  const facts = { vendor: String(r.vendor), number: String(r.number), id: String(r.invoice_id), amount: String(r.amount) };
  const head = r.due_date ? tr("{vendor} · {number} ({id}), {amount}, due {due}.", { ...facts, due: String(r.due_date) }) : tr("{vendor} · {number} ({id}), {amount}.", facts);
  const failed = arr(r.checks).filter((c) => c.result === "fail");
  // Labels and details come from the browser, already in the interface language.
  const bullets = failed.map((c) => `- **${c.label}**: ${c.detail}`).join("\n");
  const model = r.model_wrong === true ? `\n\n${tr("The model said **{said}**, which is wrong.", { said: tr(WORD[String(r.model_said)] ?? String(r.model_said)) })}` : "";
  const status =
    r.status === "released" ? `\n\n${tr("It is already **released**.")}` : r.status === "blocked" ? `\n\n${tr("It is already **blocked**.")}` : "";
  const source = tr("The recommendation comes from {source}.", { source: String(r.recommendation_source) });

  if (r.recommendation === "not_pay") {
    if (!failed.length)
      return `${tr("**Don’t pay this one.**")} ${head}\n\n${tr("All checks pass, so the reason is on the page, not in the extracted fields.")} ${source}${model}\n\n${tr("Next step: read the document before you decide.")}${status}`;
    const next = NEXT[nextKey(failed[0])];
    return `${tr("**Don’t pay this one.**")} ${head}\n\n${bullets}\n\n${next ? tr(next) : ""}${model}${status}`;
  }
  const n = arr(r.checks).filter((c) => c.result === "pass").length;
  return `${tr("**Pay.**")} ${head}\n\n${tr("{n} of {total} checks pass.", { n, total: arr(r.checks).length })} ${source}${model}${status}`;
}

function queueSummary(r: Obj): string {
  if (r.error) return String(r.error);
  const n = Number(r.count);
  if (!n) return tr("Nothing matches. No invoice is open.");
  const parts = [
    tr(n === 1 ? "**1 open invoice** {where}: {notPay} should not be paid, {pay} can be released." : "**{n} open invoices** {where}: {notPay} should not be paid, {pay} can be released.", {
      n,
      where: inSet(r.data_set),
      notPay: Number(r.not_pay),
      pay: Number(r.pay),
    }),
  ];
  const first = arr(r.invoices).find((x) => x.recommendation === "not_pay");
  if (first)
    parts.push(
      tr("I would start with {vendor} · {number} ({id}), the largest amount not to pay: {issue}.", {
        vendor: String(first.vendor),
        number: String(first.number),
        id: String(first.invoice_id),
        issue: String(first.issue),
      }),
    );
  return parts.join("\n\n");
}

function afterWrite(r: Obj): string {
  if (r.error) return String(r.error);
  if (typeof r.tell_user === "string") return r.tell_user;
  if (r.approved === false) return tr("Okay, nothing was changed.");
  return tr("Done.");
}

/* ---------- the engine ---------- */

export function offlineReply(messages: WireMessage[], screen: string, lang: Locale = "en"): ChatEvent[] {
  locale = lang;
  let start = -1;
  messages.forEach((m, i) => {
    if (m.role === "user") start = i;
  });
  if (start < 0) return say(help());
  let turn = messages.slice(start);
  let question = toEnglish(turn[0].content);
  // Typing instead of approving a card declines it; what was typed is the new request.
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
  // "it" in a follow-up: the invoice the conversation was last about.
  let lastRef: string | undefined;
  messages.slice(0, start).forEach((m) => {
    if (m.role === "user") lastRef = findRef(m.content) ?? lastRef;
    if (m.role === "tool" && m.name === "get_invoice") lastRef = ID_RE.exec(m.content)?.[0] ?? lastRef;
  });
  const ref = mentioned ?? openId ?? lastRef ?? null;

  /** Continue with the invoice, or ask which one is meant. */
  const need = (then: (ref: string) => ChatEvent[]): ChatEvent[] => {
    if (ref) return then(ref);
    if (answers.length) return say(tr("I couldn’t match that to an invoice. Try the vendor name, the invoice number or the id."));
    return callTool("ask_user", { question: tr("Which invoice do you mean? Give the vendor name, the invoice number or the id.") });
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
    if (!ids.length) return say(tr("Nothing is waiting that is safe to release."));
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
    if (r) return say(r.error ? String(r.error) : tr("I selected {field} on the page and in the field list.", { field: tr(`the ${pointed[2]}`) }));
    return need((x) => callTool("show_on_invoice", { invoice_id: x, field: pointed[1] }));
  }

  // 5. What was done this session
  if (/\bhistory\b|\blog\b|what (did i|have i) (do|done|change|changed)|who (released|blocked|changed|decided)/.test(q) && !/^(open|go to|show)\b.*\baudit( log)?\s*$/.test(q)) {
    const r = resultOf("search_audit_log");
    if (!r) return callTool("search_audit_log", mentioned ? { invoice_id: mentioned } : {});
    const rows = arr(r.newest_first).slice(0, 6);
    if (!rows.length) return say(tr("Nothing has been done in this session yet."));
    return say(tr("The latest {n} of {count} entries:", { n: rows.length, count: Number(r.count) }) + "\n\n" + rows.map((e) => `- ${String(e.when).slice(11)} · ${e.invoice_id}: ${e.what}`).join("\n"));
  }

  // 6. Go somewhere, filter the inbox or switch the data set
  const wantsNav = /\b(open|go to|goto|show|take me|switch|filter|list|view|bring up)\b/.test(q);
  const dataSet = /\btest( set)?\b/.test(q) ? "test" : /\btrain(ing)?( set)?\b/.test(q) ? "train" : "";
  const tab = /model (got|was|is) wrong|wrong (call|decision)s?|\bwrong\b/.test(q)
    ? "wrong"
    : /don'?t pay|not pay|flagged|risky|problem/.test(q)
      ? "dontpay"
      : /ready|payable|\bpay\b/.test(q)
        ? "pay"
        : /\ball\b/.test(q)
          ? "all"
          : "";
  const group = /group/.test(q) && /vendor|supplier/.test(q);
  if (wantsNav || group) {
    const page = PAGE_WORDS.find(([re]) => re.test(q))?.[1];
    const nav = resultOf("open_page");
    if (nav) return say(nav.error ? String(nav.error) : tr("You are now on {page} ({set}).", { page: String(nav.now_showing), set: String(nav.data_set) }));
    const set = dataSet ? { data_set: dataSet } : {};
    if (mentioned && !page && !fieldIn(q) && /\b(open|go to|show|view|bring up)\b/.test(q)) return callTool("open_page", { page: "invoice", invoice_id: mentioned });
    if (page && page !== "inbox" && PAGES.includes(page)) return callTool("open_page", { page, ...set });
    if (page === "inbox" || tab || group || dataSet)
      return callTool("open_page", { page: "inbox", ...set, ...(tab ? { inbox_tab: tab } : {}), ...(group ? { group_by_vendor: true } : {}) });
  }

  // 7. Explain or recommend for one invoice
  const asksWhy = /\bwhy\b|should|\bsafe\b|\brisk|fraud|explain|recommend|decide|wrong|problem|issue|can (i|we) pay|ok to pay|tell me about|what about|summar|\bcheck|\bfail/.test(q);
  if ((!/\binvoices\b/.test(q) && asksWhy && ref && (mentioned || openId || /\b(it|this|that)\b/.test(q))) || (mentioned && !wantsNav) || (answers.length && ref)) {
    const r = resultOf("get_invoice");
    if (!r) return callTool("get_invoice", { invoice_id: ref });
    return say(explain(r));
  }

  // 8. The model's wrong calls (train set)
  if (/\bwrong\b|mistake|\berrors?\b/.test(q)) {
    const r = resultOf("find_invoices");
    if (!r) return callTool("find_invoices", { model_wrong: true });
    if (r.error) return say(String(r.error));
    const n = Number(r.count);
    if (!n) return say(tr("No wrong calls to show. Answers are only known on the train set."));
    return say(
      tr(n === 1 ? "The model decided 1 invoice wrongly {where}. It is in the list above." : "The model decided {n} invoices wrongly {where}. The largest are in the list above.", {
        n,
        where: inSet(r.data_set),
      }),
    );
  }

  // 9. The queue
  if (asksWhy || /what needs|today|urgent|priorit|status|start|next|\bopen\b|how many|queue|inbox|anything/.test(q)) {
    const r = resultOf("find_invoices");
    if (!r) return callTool("find_invoices", { status: "open" });
    return say(queueSummary(r));
  }

  if (/^(hi|hello|hey|hallo|gruezi|guten (tag|morgen)|servus|salut|bonjour|bonsoir|ciao)\b|help|hilfe|aide|what can you|was kannst du|que (peux|sais)-tu/.test(t)) return say(help());
  return say(`${tr(OFFLINE_NOTE)}\n\n${help()}`);
}
