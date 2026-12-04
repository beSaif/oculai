import { INVOICES } from "@/data/invoices";
import type { ChatEvent, ToolCall, WireMessage } from "./protocol";
import { PAGES, type PageName } from "./tool-defs";

/**
 * Stands in for the model when no endpoint is configured (LLM_BASE_URL / LLM_NAME):
 * a small scripted engine that recognises the common requests and drives the same
 * tools through the same loop. It is not a language model, and the panel says so.
 * Facts come from tool results, never from here.
 */

type Obj = Record<string, unknown>;
type Inv = (typeof INVOICES)[number];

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

const GENERIC = new Set(["bureau", "garage", "hotel", "basel", "cloud", "elektro", "schweiz", "nordic", "ticino"]);

function findInvoice(text: string): Inv | null {
  const t = norm(text);
  const id = /inv-\d{3}/.exec(t);
  if (id) return INVOICES.find((x) => x.id === id[0]) ?? null;
  return (
    INVOICES.find((x) => x.number.length >= 4 && t.includes(norm(x.number))) ??
    INVOICES.find((x) =>
      norm(x.vendor)
        .split(/[^a-z0-9]+/)
        .some((w) => w.length >= 5 && !GENERIC.has(w) && t.includes(w)),
    ) ??
    null
  );
}

const nameOf = (x: Inv) => `${x.vendor} · ${x.number}`;
const tag = (x: { vendor: unknown; number: unknown; invoice_id: unknown }) => `${x.vendor} · ${x.number} (${x.invoice_id})`;

/** Open invoices as listed in the context, the ones that need a person first. */
function openFromScreen(screen: string): Inv[] {
  const rows = screen
    .split("\n")
    .map((l) => l.split(" | "))
    .filter((c) => /^inv-\d{3}$/.test(c[0]) && c[6] === "open");
  const rank = (rec: string) => (rec === "not_pay" ? 0 : rec === "review" ? 1 : 2);
  return rows
    .sort((a, b) => rank(a[5]) - rank(b[5]))
    .map((c) => INVOICES.find((x) => x.id === c[0]))
    .filter((x): x is Inv => !!x);
}

const FIELD_WORDS: [RegExp, string, string][] = [
  [/\biban\b|bank (account|details)/, "iban", "IBAN"],
  [/due date|\bdue\b|payable by/, "due_date", "due date"],
  [/invoice date|issue date/, "invoice_date", "invoice date"],
  [/invoice (number|no)|\bnumber\b/, "invoice_number", "invoice number"],
  [/\bpo\b|purchase order/, "po_number", "PO number"],
  [/vat (number|id|no)|\buid\b/, "vat_id", "VAT number"],
  [/\bnet\b/, "net_amount", "net amount"],
  [/\bvat\b|\btax\b/, "vat_amount", "VAT amount"],
  [/\btotal\b|\bamount\b|\bsum\b/, "total_amount", "total"],
  [/\bcurrency\b/, "currency", "currency"],
  [/\bvendor\b|\bsupplier\b/, "vendor_name", "vendor"],
];
const fieldIn = (t: string) => FIELD_WORDS.find(([re]) => re.test(t));

const PAGE_WORDS: [RegExp, PageName][] = [
  [/\binbox\b|\bqueue\b/, "inbox"],
  [/\bvendors?\b|supplier (list|master)/, "vendors"],
  [/\baudit\b/, "audit"],
  [/\baccuracy\b|\bevaluation\b|\bmetrics\b/, "accuracy"],
  [/\bsettings?\b|\bthreshold\b/, "settings"],
  [/\boverview\b|\bdashboard\b|\bhome\b/, "overview"],
  [/other documents|\bdocuments page\b|\bdocuments\b/, "documents"],
  [/\bdemo\b|\btour\b/, "demo"],
  [/\bupload\b/, "upload"],
  [/\bevidence\b/, "evidence"],
  [/\bcompare\b|\bcomparison\b|side by side/, "compare"],
];

const HELP = `Here is what I can do in this tool:

- **Explain a recommendation**: "Why not pay Lemaire?" or, on an invoice, "Should I pay this?"
- **Triage the queue**: "What needs me today?"
- **Show things**: "Show the Don’t pay invoices", "Where is the IBAN?", "Open the audit log"
- **Prepare actions for your approval**: "Release it", "Block it", "Set the total to 742.50", "Release everything that is ready"
- **Draft an email** to the supplier in the invoice’s language

Releasing, blocking and corrections always wait for your click.`;

const OFFLINE_NOTE =
  "I’m running on scripted demo replies because no model endpoint is configured, so I only understand a set of common requests. " +
  "Set LLM_BASE_URL, LLM_API_KEY and LLM_NAME to connect Apertus for free-form questions.";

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
const failedOf = (r: Obj, key: string) => arr(r[key]).filter((c) => c.result === "fail");

function nextStep(r: Obj): string {
  const failed = failedOf(r, "record_checks").map((c) => String(c.check));
  const vr = (r.vendor_record || {}) as Obj;
  const po = (r.purchase_order || {}) as Obj;
  const prev = r.earlier_payment as Obj | null;
  if (failed.some((c) => /Vendor in master/.test(c)))
    return "Next step: ask the person who ordered this to onboard the vendor. Until there is a vendor record, the IBAN can’t be verified either.";
  if (failed.some((c) => /IBAN/.test(c)))
    return `A new bank account on an invoice is the usual pattern of payment-redirection fraud. Next step: call ${vr.contact ?? "the supplier"} on ${vr.verified_phone} (the number from the vendor record, not the one printed on the invoice) and ask whether they changed bank.`;
  if (failed.some((c) => /Not paid before/.test(c)))
    return prev ? `It was already paid as ${prev.payment} on ${prev.paid}. Next step: block it and tell the supplier it is settled.` : "Next step: block it as a duplicate.";
  if (failed.some((c) => /purchase order/i.test(c)))
    return `Next step: ask ${po.requested_by ?? "the requester"} to raise the PO, or ask the supplier for a credit note for the difference.`;
  if (failedOf(r, "file_checks").length)
    return "The file was changed after it was issued. Next step: block it and ask the supplier for a fresh copy straight from their billing software.";
  if (failed.some((c) => /Totals/.test(c))) return "Next step: check the difference against the line items before anything is released.";
  return "";
}

function explain(r: Obj): string {
  if (r.error) return String(r.error);
  const head = `${tag(r as never)}, ${r.amount}, ${String(r.due).toLowerCase()}.`;
  const rec = r.recommendation;
  const failed = failedOf(r, "record_checks");
  const fileBad = failedOf(r, "file_checks");
  const bullets = [...failed, ...fileBad].map((c) => `- **${c.check}**: ${c.detail}`).join("\n");
  const decided = r.decided as Obj | null;
  const status =
    r.status !== "open" && decided
      ? `\n\nIt is already **${String(r.status).replace(/_/g, " ")}** (${decided.by}, ${decided.at}${decided.reason ? `: “${decided.reason}”` : ""}).`
      : "";

  if (rec === "not_pay") return `**Don’t pay this one.** ${head}\n\n${bullets}\n\n${nextStep(r)}${status}`;
  if (rec === "review") {
    const low = arr(r.fields)
      .filter((f) => typeof f.confidence === "number" && (f.confidence as number) < 0.85)
      .map((f) => `${String(f.field).replace(/_/g, " ")} ${f.value} (read at ${f.confidence})`);
    return `**Not a no, but not ready to pay.** ${head}\n\nEvery record check passes. What holds it back is how well it was read: ${low.join(", ")}.\n\nNext step: compare those values with the document, then confirm them. After that I would pay it.${status}`;
  }
  const n = arr(r.record_checks).filter((c) => c.result === "pass").length;
  const extra = failed.length ? `\n\nOne check did fail and was overridden:\n${bullets}` : "";
  return `**Pay.** ${head}\n\n${n} of ${arr(r.record_checks).length} record checks pass and the file shows no sign of editing. ${r.recommendation_reason}${extra}${status}`;
}

function queueSummary(r: Obj): string {
  const rows = arr(r.invoices);
  if (!rows.length) return "Nothing is open. The queue is clear.";
  const stop = rows.filter((x) => x.recommendation === "not_pay").sort((a, b) => Number(b.amount_chf) - Number(a.amount_chf));
  const review = rows.filter((x) => x.recommendation === "review");
  const pay = rows.filter((x) => x.recommendation === "pay");
  const sum = pay.reduce((s, x) => s + Number(x.amount_chf), 0);
  const parts = [`**${rows.length} invoices are open.**`];
  const counts = [
    stop.length ? `${stop.length} should not be paid as they stand` : "",
    review.length ? `${review.length} ${review.length === 1 ? "needs" : "need"} a human read` : "",
    pay.length ? `${pay.length} are ready to release (about CHF ${Math.round(sum).toLocaleString("de-CH")}, every check passes)` : "",
  ].filter(Boolean);
  if (counts.length) parts.push(counts.join(", ") + ".");
  const first = stop[0] ?? review[0];
  if (first) parts.push(`I would start with ${first.vendor} (${first.invoice_id}): it is the largest amount at risk.`);
  return parts.join("\n\n");
}

function afterWrite(r: Obj): string {
  if (r.error) return String(r.error);
  if (typeof r.tell_user === "string") return r.tell_user;
  if (r.approved === false) return r.user_said ? "Okay, I left it as it is." : "Okay, nothing was changed.";
  const done = arr(r.done);
  if (done.length) {
    const words = done.map((d) => {
      const inv = INVOICES.find((x) => x.id === d.invoice_id);
      return `${inv ? nameOf(inv) : d.invoice_id}: ${String(d.outcome).replace(/_/g, " ")}`;
    });
    const left = Array.isArray(r.still_open) ? r.still_open.length : null;
    return `Done. ${words.join("; ")}.${left != null ? ` ${left} ${left === 1 ? "invoice is" : "invoices are"} still open.` : ""}`;
  }
  if (r.confirmed) return `Confirmed. The recommendation is now **${String(r.recommendation_now).replace("_", " ")}**.`;
  if (r.field) {
    const bad = Array.isArray(r.failed_checks_now) ? (r.failed_checks_now as string[]) : [];
    return `Corrected. The checks ran again: ${bad.length ? `still failing: ${bad.join(", ")}` : "all pass"}. Recommendation: **${String(r.recommendation_now).replace("_", " ")}**.`;
  }
  return "Done.";
}

/* ---------- the engine ---------- */

export function offlineReply(messages: WireMessage[], screen: string): ChatEvent[] {
  let start = -1;
  messages.forEach((m, i) => {
    if (m.role === "user") start = i;
  });
  if (start < 0) return say(HELP);
  let turn = messages.slice(start);
  let question = turn[0].content;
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

  const openId = /Open invoice: (inv-\d{3})/.exec(screen)?.[1];
  const mentioned = findInvoice(said);
  // "it" in a follow-up: the invoice the conversation was last about.
  let lastId: string | undefined;
  messages.slice(0, start).forEach((m) => {
    if (m.role === "user") lastId = findInvoice(m.content)?.id ?? lastId;
    if (m.role === "assistant")
      (m.tool_calls || []).forEach((c) => {
        const id = /inv-\d{3}/.exec(c.function.arguments)?.[0];
        if (id && !/find_invoices|propose_decision/.test(c.function.name)) lastId = id;
      });
  });
  const inv = mentioned ?? INVOICES.find((x) => x.id === openId) ?? INVOICES.find((x) => x.id === lastId) ?? null;

  /** Continue with the invoice, or ask which one is meant. */
  const need = (then: (x: Inv) => ChatEvent[]): ChatEvent[] => {
    if (inv) return then(inv);
    if (answers.length) return say("I couldn’t match that to an invoice. Try the vendor name or the id, for example inv-002.");
    const options = openFromScreen(screen).slice(0, 4).map(nameOf);
    return callTool("ask_user", { question: "Which invoice do you mean?", options });
  };

  const wrote = resultOf("propose_decision") ?? resultOf("propose_correction");

  // 1. Correct a field: "set the total to 742.50"
  const fix = /(?:set|change|correct|fix|update)\s+(?:the\s+)?(.+?)\s+(?:to|=|should be)\s+(.+)$/.exec(q) ?? /(?:the\s+)?(.+?)\s+(?:is|should be)\s+actually\s+(.+)$/.exec(q);
  if (fix && fieldIn(fix[1])) {
    if (wrote) return say(afterWrite(wrote));
    const value = question.slice(question.length - fix[2].length).replace(/[.!?\s]+$/, "");
    return need((x) => callTool("propose_correction", { invoice_id: x.id, field: fieldIn(fix[1])![1], value }));
  }

  // 2. Confirm low-confidence fields
  if (/\bconfirm\b/.test(q) && /field|value|total|due|read|them|it\b/.test(q)) {
    if (wrote) return say(afterWrite(wrote));
    const r = resultOf("get_invoice");
    if (!r) return need((x) => callTool("get_invoice", { invoice_id: x.id }));
    const low = Array.isArray(r.low_confidence_fields) ? (r.low_confidence_fields as string[]) : [];
    if (r.recommendation !== "review" || !low.length) return say(`Nothing on ${r.vendor} is waiting to be confirmed.`);
    const key = low.includes("total_amount") ? "total_amount" : low[0];
    const f = arr(r.fields).find((x) => x.field === key);
    return callTool("propose_correction", { invoice_id: r.invoice_id, field: key, value: String(f?.value ?? "") });
  }

  // 3. Release everything that is ready
  if (/\b(release|pay|approve)\b.*\b(all|every|everything|ready|safe)\b/.test(q) && !/\?|should|which|what/.test(q)) {
    if (wrote) return say(afterWrite(wrote));
    const r = resultOf("find_invoices");
    if (!r) return callTool("find_invoices", { recommendation: "pay", status: "open" });
    const ids = arr(r.invoices).map((x) => String(x.invoice_id));
    if (!ids.length) return say("Nothing is waiting that is safe to release.");
    return callTool("propose_decision", { invoice_ids: ids, action: "release" });
  }

  // 4. Release or block one invoice
  const act = /^(?:ok(?:ay)?[, ]+|please\s+|then\s+|go ahead and\s+|yes[, ]+)*(release|pay|approve|block|reject|flag|stop)\b/.exec(q);
  if (act && !/\?|should|why/.test(q)) {
    if (wrote) return say(afterWrite(wrote));
    const action = /release|pay|approve/.test(act[1]) ? "release" : "block";
    const reason = /(?:because|reason:|since)\s+(.+)$/i.exec(question)?.[1] ?? "";
    return need((x) => callTool("propose_decision", { invoice_ids: [x.id], action, ...(reason ? { reason } : {}) }));
  }

  // 5. Email to the supplier
  if (/e-?mail|\bdraft\b|write to|reply to/.test(q)) {
    const r = resultOf("draft_supplier_email");
    if (r) return say(r.error ? String(r.error) : `The draft is in ${r.language}, addressed to ${r.to}. Nothing has been sent: copy it from the card when you are happy with it.`);
    return need((x) => callTool("draft_supplier_email", { invoice_id: x.id }));
  }

  // 6. Point at something on the invoice
  const viewWord = /\bparsed\b/.test(q) ? "parsed" : /\boriginal\b/.test(q) ? "original" : "";
  const fileTab = /file checks?|forensic/.test(q);
  const pointed = /\b(where|show|highlight|point|find|see)\b/.test(q) ? fieldIn(q) : undefined;
  if (viewWord || fileTab || (pointed && !PAGE_WORDS.some(([re]) => re.test(q)))) {
    const r = resultOf("show_on_invoice");
    if (r)
      return say(
        r.error ? String(r.error) : pointed ? `I highlighted the ${pointed[2]} on the document and in the field list.` : viewWord ? `The document now shows the ${viewWord} view.` : "The checks card now shows the file checks.",
      );
    return need((x) =>
      callTool("show_on_invoice", {
        invoice_id: x.id,
        ...(pointed ? { field: pointed[1] } : {}),
        ...(viewWord ? { document_view: viewWord } : {}),
        ...(fileTab ? { checks_tab: "file" } : {}),
      }),
    );
  }

  // 7. Audit trail
  if (/\baudit\b|\bhistory\b|\blog\b|who (released|blocked|approved|changed|overrode|decided)/.test(q) && !/^(open|go to|show)\b.*\baudit( log)?\s*$/.test(q)) {
    const r = resultOf("search_audit_log");
    if (!r) return callTool("search_audit_log", mentioned ? { invoice_id: mentioned.id } : openId && /this|it\b/.test(q) ? { invoice_id: openId } : {});
    const rows = arr(r.newest_first).slice(0, 6);
    if (!rows.length) return say("The audit log has no entries for that.");
    return say(`The latest ${rows.length} of ${r.count} entries:\n\n` + rows.map((e) => `- ${String(e.when).slice(5, 16)} · ${e.who}: ${e.what}`).join("\n"));
  }

  // 8. Go somewhere, or filter the inbox
  const wantsNav = /\b(open|go to|goto|show|take me|switch|filter|list|view|bring up)\b/.test(q);
  const tab = /don'?t pay|not pay|flagged|risky|blocked|problem/.test(q) ? "dontpay" : /needs? review|to review|low confidence/.test(q) ? "review" : /ready|payable|\bpay\b/.test(q) ? "pay" : /\ball\b/.test(q) ? "all" : "";
  const group = /group/.test(q) && /vendor|supplier/.test(q);
  if (wantsNav || group) {
    const page = PAGE_WORDS.find(([re]) => re.test(q))?.[1];
    const nav = resultOf("open_page");
    if (nav) {
      if (nav.error) return say(String(nav.error));
      const ids = Array.isArray((nav.state as Obj | undefined)?.rows_shown_in_order) ? ((nav.state as Obj).rows_shown_in_order as string[]) : null;
      if (ids && (tab || group)) {
        const names = ids.map((id) => INVOICES.find((x) => x.id === id)).filter((x): x is Inv => !!x);
        return say(`${nav.now_showing}.${names.length && names.length <= 6 ? "\n\n" + names.map((x) => `- ${nameOf(x)} (${x.id})`).join("\n") : ""}`);
      }
      return say(`You are now on ${nav.now_showing}.`);
    }
    if (page === "evidence" || page === "compare") return need((x) => callTool("open_page", { page, invoice_id: x.id }));
    if (page && page !== "inbox" && PAGES.includes(page)) return callTool("open_page", { page });
    if (page === "inbox" || tab || group) return callTool("open_page", { page: "inbox", ...(tab ? { inbox_tab: tab } : {}), ...(group ? { group_by_vendor: true } : {}) });
    if (mentioned && /\b(open|go to|show|view|bring up)\b/.test(q) && !fieldIn(q)) return callTool("open_page", { page: "invoice", invoice_id: mentioned.id });
  }

  // 9. Who to call
  if (/\bcall\b|\bphone\b|\btelephone\b|number to|\bcontact\b/.test(q)) {
    const r = resultOf("get_invoice");
    if (!r) return need((x) => callTool("get_invoice", { invoice_id: x.id }));
    const vr = r.vendor_record as Obj | null;
    if (!vr) return say(`${r.vendor} has no vendor record, so there is no verified number. Don’t use a number printed on the invoice to confirm bank details.`);
    return say(
      `Call ${vr.contact ?? r.vendor} on **${vr.verified_phone}**. That number is from the vendor record ${r.vendor_id}, not from the invoice.` +
        (vr.phone_printed_on_invoice_not_on_file ? ` The invoice prints ${vr.phone_printed_on_invoice_not_on_file}, which is not on file: don’t use it.` : ""),
    );
  }

  // 10. Purchase order
  if (/\bpo\b|purchase order|\bbudget\b|who (ordered|requested)/.test(q)) {
    const r = resultOf("get_invoice");
    if (!r) return need((x) => callTool("get_invoice", { invoice_id: x.id }));
    const po = r.purchase_order as Obj;
    if (!po.number) return say(`There is no PO on ${r.vendor} · ${r.number}. ${po.note}.`);
    const check = arr(r.record_checks).find((c) => /purchase order/i.test(String(c.check)));
    return say(`**${po.number}**, requested by ${po.requested_by}. Approved ${po.approved}, invoiced before ${po.invoiced_before}; this invoice is ${r.amount}.\n\n${check ? `${check.result === "pass" ? "Within the PO" : "Over the PO"}: ${check.detail}.` : ""}`);
  }

  // 11. Explain or recommend for one invoice
  const asksWhy = /\bwhy\b|should|\bsafe\b|\brisk|fraud|explain|recommend|decide|wrong|problem|issue|can (i|we) pay|ok to pay|tell me about|what about|summar|\bcheck/.test(q);
  if ((asksWhy && inv && (mentioned || openId || /\b(it|this|that)\b/.test(q))) || (mentioned && !wantsNav) || (answers.length && inv)) {
    const r = resultOf("get_invoice");
    if (!r) return callTool("get_invoice", { invoice_id: inv!.id });
    return say(explain(r));
  }

  // 12. The queue
  if (asksWhy || /what needs|today|urgent|priorit|status|start|next|open invoices|\bdue\b|how many|queue|inbox|anything/.test(q)) {
    const r = resultOf("find_invoices");
    if (!r) return callTool("find_invoices", { status: "open" });
    return say(queueSummary(r));
  }

  if (/^(hi|hello|hey|hallo|bonjour|ciao)\b|help|what can you/.test(t)) return say(HELP);
  return say(`${OFFLINE_NOTE}\n\n${HELP}`);
}
