/** Mock settings for the Settings screen (Settings.dc.html). */

export type Role = "clerk" | "lead" | "auditor" | "admin";

/** The person signed in: shown in the sidebar and written on every audit-log entry. */
export const CURRENT_USER = { name: "Michael Scout", title: "Regional Manager", initials: "MS", email: "michael.scout@yourcompany.ch" } as const;
export type SectionId = "dataset" | "demo" | "language" | "models" | "rules" | "payment" | "approvals" | "vendor" | "retention" | "users" | "integrations";
export type ExportFormat = "csv" | "pain" | "abacus";

export interface SettingsUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  last: string;
  you?: boolean;
}

export interface SettingsValues {
  threshold: string;
  chkVendor: boolean;
  chkIban: boolean;
  chkDup: boolean;
  chkPo: boolean;
  poTol: string;
  chkTotals: boolean;
  round5: boolean;
  chkTamper: boolean;
  autoRelease: boolean;
  autoMax: string;
  /** IBAN (mod-97) and payment reference (QR mod-10, RF mod-97) checksums. */
  payChecksums: boolean;
  /** What happens when the Swiss QR code and the printed text disagree. */
  payQrMismatch: "trust" | "review" | "stop";
  /** Days the first payment to a bank account that isn't on file waits. "0" = no wait. */
  payCoolDays: string;
  /** A change of bank details is confirmed by phone, on the number in the vendor master. */
  payCallback: boolean;
  /** IBAN country differs from the vendor's country (CH and LI count as one). */
  payCountry: boolean;
  approveAbove: string;
  approver: "lead" | "two";
  leadOnly: boolean;
  notifyLead: boolean;
  dbPath: string;
  syncEvery: "15" | "60" | "night";
  keepOriginals: string;
  keepLogs: string;
  archivePath: string;
  users: SettingsUser[];
  exportFmt: ExportFormat;
  exportPath: string;
  exportWhen: "release" | "daily";
  debtorIban: string;
}

export type SettingKey = keyof SettingsValues;

export const DEFAULT_SETTINGS: SettingsValues = {
  threshold: "0.85",
  chkVendor: true,
  chkIban: true,
  chkDup: true,
  chkPo: true,
  poTol: "5",
  chkTotals: true,
  round5: true,
  chkTamper: true,
  autoRelease: false,
  autoMax: "2000",
  payChecksums: true,
  payQrMismatch: "review",
  payCoolDays: "5",
  payCallback: true,
  payCountry: true,
  approveAbove: "10000",
  approver: "lead",
  leadOnly: true,
  notifyLead: true,
  dbPath: "/srv/ap/data/company.sqlite",
  syncEvery: "15",
  keepOriginals: "10",
  keepLogs: "90",
  archivePath: "/srv/ap/archive",
  users: [
    { id: "u1", name: CURRENT_USER.name, email: CURRENT_USER.email, role: "admin", last: "Now", you: true },
    { id: "u2", name: "Nadia Bühler", email: "nadia.buehler@yourcompany.ch", role: "clerk", last: "04.12.2026 09:31" },
    { id: "u3", name: "Lea Meier", email: "lea.meier@yourcompany.ch", role: "lead", last: "04.12.2026 08:47" },
    { id: "u4", name: "Marco Brunner", email: "marco.brunner@yourcompany.ch", role: "auditor", last: "02.12.2026 16:10" },
  ],
  exportFmt: "pain",
  exportPath: "/srv/ap/export",
  exportWhen: "release",
  debtorIban: "CH93 0076 2011 6238 5295 7",
};

/** [id, label, intro, setting keys that belong to the section]. Labels stay English; the screen translates them. */
export const SECTIONS: ReadonlyArray<readonly [SectionId, string, string, readonly SettingKey[]]> = [
  ["dataset", "Data set", "Which invoices the inbox and the invoice pages show. Applies at once, on this browser only.", []],
  ["demo", "Demo mode", "A guided tour over the real screens, for presenting. Applies at once, on this browser only.", []],
  [
    "language",
    "Language",
    "The language of the interface. Applies at once and is remembered in this browser. Oscar answers in the language you write in.",
    [],
  ],
  ["models", "Models & privacy", "Which models read and decide, and where they run.", []],
  [
    "rules",
    "Decision rules",
    "When an invoice gets Pay, Needs review or Don't pay.",
    ["threshold", "chkVendor", "chkIban", "chkDup", "chkPo", "poTol", "chkTotals", "round5", "chkTamper", "autoRelease", "autoMax"],
  ],
  [
    "payment",
    "Payment details",
    "QR-bill and bank changes.",
    ["payChecksums", "payQrMismatch", "payCoolDays", "payCallback", "payCountry"],
  ],
  ["approvals", "Approvals", "Who has to sign off before money moves.", ["approveAbove", "approver", "leadOnly", "notifyLead"]],
  ["vendor", "Vendor data source", "The company records every invoice is checked against.", ["dbPath", "syncEvery"]],
  ["retention", "Retention", "How long originals and logs are kept.", ["keepOriginals", "keepLogs", "archivePath"]],
  ["users", "Users & roles", "Who can review, release and change settings.", ["users"]],
  [
    "integrations",
    "Integrations",
    "Where released payments go, and where invoices come from.",
    ["exportFmt", "exportPath", "exportWhen", "debtorIban"],
  ],
];

export type CheckSetting = "chkVendor" | "chkIban" | "chkDup" | "chkPo" | "chkTotals" | "chkTamper";

export const RULE_CHECKS: ReadonlyArray<readonly [CheckSetting, string, string]> = [
  ["chkVendor", "Vendor is in the vendor master", "Supplier name and VAT number match a known vendor."],
  ["chkIban", "IBAN matches the vendor", "The bank account on the invoice is the one on file for that vendor."],
  ["chkDup", "Not paid before", "No earlier payment with the same vendor, number and amount."],
  ["chkPo", "Within the purchase order", "The total fits the open amount of the referenced PO."],
  ["chkTotals", "Totals add up", "Line items plus VAT equal the total on the invoice."],
  [
    "chkTamper",
    "Document not tampered with",
    "Looks for edited PDF text layers, mixed fonts in amounts and arithmetic that doesn't match.",
  ],
];

export const MODEL_ROWS = [
  { job: "Decision", what: "Pay or Don't pay, with the reason", model: "Apertus 70B Instruct", detail: "open weights · 8-bit", host: "gpu-01.internal" },
  { job: "Extraction", what: "Reads fields into structured data", model: "Apertus 8B Instruct", detail: "open weights · 16-bit", host: "gpu-01.internal" },
  { job: "Text reading", what: "OCR for scans and phone photos", model: "Open-source OCR engine", detail: "DE · FR · IT · EN", host: "gpu-01.internal" },
] as const;

export const DB_TABLES = [
  { name: "vendors", use: "Vendor check, VAT numbers", rows: "214" },
  { name: "bank_accounts", use: "IBAN check", rows: "236" },
  { name: "payments", use: "Duplicate check", rows: "18'402" },
  { name: "purchase_orders", use: "PO check and tolerance", rows: "1'077" },
] as const;

export const ROLE_LABEL: Record<Role, string> = {
  clerk: "AP clerk",
  lead: "AP lead",
  auditor: "Auditor (read-only)",
  admin: "Admin",
};

/** [action, allowed for clerk, lead, auditor, admin] */
export const PERMS: ReadonlyArray<readonly [string, readonly [boolean, boolean, boolean, boolean]]> = [
  ["Review invoices and confirm fields", [true, true, false, true]],
  ["Release up to the approval limit", [true, true, false, true]],
  ["Release above the limit, override a failed check", [false, true, false, true]],
  ["Read the audit log and accuracy reports", [true, true, true, true]],
  ["Change settings and users", [false, false, false, true]],
];

/** [id, label, description, disabled] */
export const EXPORT_FORMATS: ReadonlyArray<readonly [ExportFormat, string, string, boolean]> = [
  ["csv", "CSV", "One row per payment, semicolon separated.", false],
  ["pain", "pain.001 payment file", "ISO 20022 file for your bank, Swiss Payment Standards.", false],
  ["abacus", "Abacus", "Direct connector: payments land in Abacus as open items.", false],
];
