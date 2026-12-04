/**
 * The assistant's tools: one list, used by the server (sent to the model as JSON
 * schema) and by the browser (which runs them, because the app state lives there).
 *
 * `cls` decides how the browser treats a call:
 *   read  – runs at once, returns data
 *   ui    – runs at once, changes what is on screen (never data)
 *   ask   – shows a question with quick replies and waits for the user
 *   write – shows a confirm card; nothing changes until the user approves it
 */

export type ToolClass = "read" | "ui" | "ask" | "write";

export interface ToolDef {
  name: string;
  cls: ToolClass;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export const FIELD_KEYS = [
  "vendor_name",
  "vat_id",
  "invoice_number",
  "invoice_date",
  "due_date",
  "po_number",
  "iban",
  "currency",
  "net_amount",
  "vat_amount",
  "total_amount",
] as const;

export const PAGES = [
  "overview",
  "inbox",
  "invoice",
  "evidence",
  "compare",
  "vendors",
  "audit",
  "accuracy",
  "settings",
  "documents",
  "demo",
  "upload",
] as const;
export type PageName = (typeof PAGES)[number];

const INVOICE_ID = { type: "string", description: "Invoice id such as inv-002. Use ids from the invoice list in the context." };

export const TOOLS: ToolDef[] = [
  {
    name: "get_invoice",
    cls: "read",
    description:
      "Read everything known about one invoice: extracted fields with confidence, the six record checks, the file checks, purchase order, vendor record, earlier payments, the current decision and the activity so far. Call this before you explain or recommend anything about an invoice.",
    parameters: { type: "object", properties: { invoice_id: INVOICE_ID }, required: ["invoice_id"] },
  },
  {
    name: "find_invoices",
    cls: "read",
    description:
      "List invoices that match filters, with live status. Use it for questions about several invoices (what is open, what is due soon, what is risky).",
    parameters: {
      type: "object",
      properties: {
        recommendation: { type: "string", enum: ["pay", "not_pay", "review"], description: "The system's recommendation." },
        status: { type: "string", enum: ["open", "released", "blocked", "with_ap_lead"], description: "Where the invoice is in the workflow." },
        due_within_days: { type: "integer", description: "Only invoices due within this many days from today (overdue ones included)." },
        query: { type: "string", description: "Text to match against vendor name or invoice number." },
      },
    },
  },
  {
    name: "search_audit_log",
    cls: "read",
    description: "Search the audit log to answer a question about the past: who released, blocked or changed something, and when. To simply show the audit log page, use open_page instead.",
    parameters: {
      type: "object",
      properties: {
        invoice_id: INVOICE_ID,
        query: { type: "string", description: "Text to match, for example a person, 'override' or 'bank'." },
      },
    },
  },
  {
    name: "open_page",
    cls: "ui",
    description:
      "Open a page of the app for the user, or filter the inbox. Use it whenever the user says open, go to, show me or list: 'open the audit log' is page audit; 'show me the don't pay invoices' is page inbox with inbox_tab dontpay; 'open the Lemaire invoice' is page invoice with invoice_id. For 'invoice', 'evidence' and 'compare' pass invoice_id. 'upload' opens the upload dialog.",
    parameters: {
      type: "object",
      properties: {
        page: { type: "string", enum: [...PAGES] },
        invoice_id: INVOICE_ID,
        inbox_tab: { type: "string", enum: ["all", "pay", "review", "dontpay"] },
        inbox_query: { type: "string", description: "Search text for the inbox (vendor, number or amount)." },
        group_by_vendor: { type: "boolean" },
      },
      required: ["page"],
    },
  },
  {
    name: "show_on_invoice",
    cls: "ui",
    description:
      "Point the user at something on an invoice. Use it for 'where is the IBAN?', 'show me the total', 'highlight the due date': pass that field in `field` and it is highlighted on the document. It can also switch the document between the original and the parsed view, or the checks card between record and file checks. Opens the invoice first if needed.",
    parameters: {
      type: "object",
      properties: {
        invoice_id: INVOICE_ID,
        field: { type: "string", enum: [...FIELD_KEYS], description: "The field the user asks about, for example iban or total_amount." },
        document_view: { type: "string", enum: ["original", "parsed"] },
        checks_tab: { type: "string", enum: ["record", "file"] },
      },
    },
  },
  {
    name: "ask_user",
    cls: "ask",
    description:
      "Ask the user one short question when you cannot continue without their answer (which invoice, which of two options, a fact only they know). Offer 2 to 4 short options when you can. Do not use it for things you can look up.",
    parameters: {
      type: "object",
      properties: {
        question: { type: "string" },
        options: { type: "array", items: { type: "string" }, description: "Short answers the user can pick with one click." },
      },
      required: ["question"],
    },
  },
  {
    name: "propose_decision",
    cls: "write",
    description:
      "Propose to release (pay) or block one or more open invoices. The user sees a confirm card and must approve it; nothing changes until they do. Going against the system's recommendation needs a reason of at least 10 characters and can only be done one invoice at a time.",
    parameters: {
      type: "object",
      properties: {
        invoice_ids: { type: "array", items: { type: "string" }, description: "Invoice ids, for example [\"inv-001\"]." },
        action: { type: "string", enum: ["release", "block"] },
        reason: { type: "string", description: "Why, in the user's words. Required when going against the recommendation." },
      },
      required: ["invoice_ids", "action"],
    },
  },
  {
    name: "propose_correction",
    cls: "write",
    description:
      "Propose a corrected value for one extracted field of an invoice. The user must approve it; the checks then run again. When the user asks to confirm the fields on a Needs review invoice, call it with field total_amount and an empty value: that confirms the low-confidence values as read. Dates are dd.mm.yyyy, amounts are plain numbers.",
    parameters: {
      type: "object",
      properties: {
        invoice_id: INVOICE_ID,
        field: { type: "string", enum: [...FIELD_KEYS] },
        value: { type: "string" },
      },
      required: ["invoice_id", "field"],
    },
  },
  {
    name: "draft_supplier_email",
    cls: "read",
    description:
      "Get a draft email to the supplier about this invoice, in the language of the invoice. The user sees the draft as a card with a copy button, so do not repeat its text. Nothing is sent.",
    parameters: { type: "object", properties: { invoice_id: INVOICE_ID }, required: ["invoice_id"] },
  },
];

export const TOOL_BY_NAME: Record<string, ToolDef> = Object.fromEntries(TOOLS.map((t) => [t.name, t]));
