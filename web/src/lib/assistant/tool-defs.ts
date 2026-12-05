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
import type { DocField } from "@/lib/dataset";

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

/** The 15 extracted fields (DOC_FIELDS in lib/dataset). */
export const FIELD_KEYS = [
  "name",
  "uid",
  "street",
  "house_number",
  "zip",
  "city",
  "country",
  "number",
  "issued_on",
  "due_on",
  "currency",
  "subtotal",
  "total",
  "iban",
  "reference",
] as const satisfies readonly DocField[];

export const PAGES = ["inbox", "invoice", "vendors", "audit", "accuracy", "settings"] as const;
export type PageName = (typeof PAGES)[number];

const INVOICE_ID = {
  type: "string",
  description: "Invoice id such as doc-xxxxxxxxxxxx (from find_invoices or the context). An invoice number or a vendor name also works.",
};
const FIELD = {
  type: "string",
  enum: [...FIELD_KEYS],
  description:
    "Extracted field: name (vendor), uid, street, house_number, zip, city, country, number (invoice number), issued_on, due_on, currency, subtotal, total, iban, reference.",
};

export const TOOLS: ToolDef[] = [
  {
    name: "get_invoice",
    cls: "read",
    description:
      "Read everything known about one invoice: the 15 extracted fields, the eight checks (company database, IBAN and payment reference, dates, amounts) with their details, the risk score and its parts, the recommendation and why, the model's own answer (and on the train set whether it was wrong), corrections and the decision taken so far. Call this before you explain or recommend anything about an invoice.",
    parameters: { type: "object", properties: { invoice_id: INVOICE_ID }, required: ["invoice_id"] },
  },
  {
    name: "find_invoices",
    cls: "read",
    description:
      "List invoices of the data set shown now that match filters, with live status. Use it for questions about several invoices (what is open, what should not be paid, what did the model get wrong, all invoices of a vendor). Returns the count and the first 25 matches, largest amount first.",
    parameters: {
      type: "object",
      properties: {
        recommendation: { type: "string", enum: ["pay", "not_pay"], description: "The recommendation shown for the invoice." },
        status: { type: "string", enum: ["open", "released", "blocked"], description: "Open until someone releases or blocks it." },
        failed_check: { type: "string", enum: ["vendor", "blacklist", "iban", "reference", "duplicate", "complete", "dates", "amounts"], description: "Only invoices where this check fails." },
        model_wrong: { type: "boolean", description: "Train set only: invoices where the model's decision is not the right answer." },
        query: { type: "string", description: "Text to match against vendor name, invoice number or id." },
      },
    },
  },
  {
    name: "search_audit_log",
    cls: "read",
    description:
      "Search what was done this session: corrections, releases, blocks and reopens, newest first. To simply show the audit log page, use open_page instead.",
    parameters: {
      type: "object",
      properties: {
        invoice_id: INVOICE_ID,
        query: { type: "string", description: "Text to match, for example 'released', 'iban' or 'against'." },
      },
    },
  },
  {
    name: "open_page",
    cls: "ui",
    description:
      "Open a page of the app for the user, filter the inbox or switch the data set. Use it whenever the user says open, go to, show me or list: 'open the audit log' is page audit; 'show me the don't pay invoices' is page inbox with inbox_tab dontpay; 'open invoice 2024-118' is page invoice with invoice_id; 'switch to the test set' is data_set test.",
    parameters: {
      type: "object",
      properties: {
        page: { type: "string", enum: [...PAGES] },
        invoice_id: INVOICE_ID,
        inbox_tab: { type: "string", enum: ["all", "pay", "dontpay", "wrong"], description: "wrong: train set only, invoices the model decided wrongly." },
        inbox_query: { type: "string", description: "Search text for the inbox (vendor, number or amount)." },
        group_by_vendor: { type: "boolean" },
        data_set: { type: "string", enum: ["train", "test"], description: "Switch the data set the app shows." },
      },
      required: ["page"],
    },
  },
  {
    name: "show_on_invoice",
    cls: "ui",
    description:
      "Point the user at something on an invoice. Use it for 'where is the IBAN?', 'show me the total': pass that field and it is selected on the page and in the field list. It can also switch the side panel between checks and extracted fields, and the document between page (as read, straightened when it was a photo), photo and standard (every invoice redrawn as one standard sheet). Opens the invoice first if needed.",
    parameters: {
      type: "object",
      properties: {
        invoice_id: INVOICE_ID,
        field: FIELD,
        panel: { type: "string", enum: ["checks", "fields"] },
        document_view: { type: "string", enum: ["page", "photo", "standard"] },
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
      "Propose to release (pay), block or reopen invoices. The user sees a confirm card and must approve it; nothing changes until they do. Several invoices (up to 50) at once only when every one follows its recommendation; going against a recommendation is one invoice at a time. A released or blocked invoice must be reopened before it can be decided again.",
    parameters: {
      type: "object",
      properties: {
        invoice_ids: { type: "array", items: { type: "string" }, description: 'Invoice ids, for example ["doc-xxxxxxxxxxxx"].' },
        action: { type: "string", enum: ["release", "block", "reopen"] },
      },
      required: ["invoice_ids", "action"],
    },
  },
  {
    name: "propose_correction",
    cls: "write",
    description:
      "Propose a corrected value for one extracted field of an invoice. The user must approve it; the checks then run again on the corrected values and the recommendation follows them. Dates are dd.mm.yyyy, amounts plain numbers, currency CHF or EUR, country two letters. An empty value means the field is not on the invoice.",
    parameters: {
      type: "object",
      properties: {
        invoice_id: INVOICE_ID,
        field: FIELD,
        value: { type: "string" },
      },
      required: ["invoice_id", "field", "value"],
    },
  },
];

export const TOOL_BY_NAME: Record<string, ToolDef> = Object.fromEntries(TOOLS.map((t) => [t.name, t]));

/** Required arguments that may be an empty string: an empty correction means "not on the invoice". */
const MAY_BE_EMPTY = new Set(["value"]);
/** What the model writes when it has no value: "", "none", "this", the example id doc-xxxxxxxxxxxx… */
const PLACEHOLDER = /^\s*(|none|null|undefined|n\/?a|unknown|this|it|current|-|doc-x+)\s*$/i;

/**
 * The required arguments a call left out or sent empty. Apertus sometimes calls a tool with
 * `invoice_id: ""`, `"none"` or the example id when it has nothing to look up; such a call is refused before it runs.
 */
export function missingArgs(def: ToolDef, args: Record<string, unknown>): string[] {
  return (def.parameters.required ?? []).filter((k) => {
    const v = args[k];
    if (v == null) return true;
    if (typeof v === "string") return !MAY_BE_EMPTY.has(k) && PLACEHOLDER.test(v);
    if (Array.isArray(v)) return v.length === 0;
    return false;
  });
}
