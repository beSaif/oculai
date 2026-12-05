/** Mock settings for the Settings screen (Settings.dc.html). */

export type Role = "clerk" | "lead" | "auditor" | "admin";
export type SectionId = "dataset" | "demo" | "models" | "rules" | "approvals" | "vendor" | "retention" | "users" | "integrations";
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
  chkVendor: boolean;
  chkIban: boolean;
  chkQrRef: boolean;
  chkDup: boolean;
  chkTotals: boolean;
  round5: boolean;
  autoRelease: boolean;
  autoMax: string;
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
  chkVendor: true,
  chkIban: true,
  chkQrRef: true,
  chkDup: true,
  chkTotals: true,
  round5: true,
  autoRelease: false,
  autoMax: "2000",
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
    { id: "u1", name: "Saif K.", email: "saif.kader@yourcompany.ch", role: "admin", last: "Now", you: true },
    { id: "u2", name: "Nadia Bühler", email: "nadia.buehler@yourcompany.ch", role: "clerk", last: "04.12.2026 09:31" },
    { id: "u3", name: "Lea Meier", email: "lea.meier@yourcompany.ch", role: "lead", last: "04.12.2026 08:47" },
    { id: "u4", name: "Marco Brunner", email: "marco.brunner@yourcompany.ch", role: "auditor", last: "02.12.2026 16:10" },
  ],
  exportFmt: "pain",
  exportPath: "/srv/ap/export",
  exportWhen: "release",
  debtorIban: "CH93 0076 2011 6238 5295 7",
};

/** [id, label, intro, setting keys that belong to the section] */
export const SECTIONS: ReadonlyArray<readonly [SectionId, string, string, readonly SettingKey[]]> = [
  ["dataset", "Data set", "Which invoices the list and detail pages show. Applies at once, on this browser only.", []],
  ["demo", "Demo mode", "A guided tour over the real screens, for presenting. Applies at once, on this browser only.", []],
  ["models", "Models & privacy", "Which models read and decide, and where they run.", []],
  [
    "rules",
    "Decision rules",
    "Deterministic checks against ElsinoreDB, Swiss QR/IBAN standards, and Stage-2 VAT math.",
    ["chkVendor", "chkIban", "chkQrRef", "chkDup", "chkTotals", "round5", "autoRelease", "autoMax"],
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

export type CheckSetting = "chkVendor" | "chkIban" | "chkQrRef" | "chkDup" | "chkTotals";

export const RULE_CHECKS: ReadonlyArray<readonly [CheckSetting, string, string]> = [
  ["chkVendor", "Vendor master & blacklist screening", "UID matches ElsinoreDB vendors; name, UID and IBAN are absent from blacklist."],
  ["chkIban", "IBAN format & vendor match", "ISO 13616 country length and Mod-97 checksum pass, matching the IBAN on file."],
  ["chkQrRef", "Swiss QR-IBAN / RF reference check", "Enforces 27-digit QRR Mod-10 and ISO-11649 RF Mod-97 pairing rules."],
  ["chkDup", "Not paid before", "No earlier payment with the same vendor key and invoice number in paid_invoices."],
  ["chkTotals", "Dates, totals & Stage-2 printed VAT match", "Due date >= issue date, positive amounts <= 15% VAT bound, and subtotal + VAT = total."],
];

export const MODEL_ROWS = [
  { job: "Invoice Extraction", what: "Reads all 11 invoice fields into JSON", model: "Apertus-8B-Artificialy", detail: "160 MB LoRA on Apertus-v1.5-8B · 19.05 GB VRAM", host: "gpu-01.internal" },
  { job: "VAT Math Audit", what: "Checks printed subtotal, VAT rate & total", model: "Apertus-v1.5-8B Base", detail: "Reuses same weights in VRAM · 0 extra memory", host: "gpu-01.internal" },
  { job: "OCR & Swiss QR", what: "PDF text, scans, photos & QR-bill decode", model: "PyMuPDF + PP-OCRv6 + zxing-cpp", detail: "Local CPU · DE · FR · IT · EN", host: "cpu-01.internal" },
] as const;

export const DB_TABLES = [
  { name: "vendors", use: "Vendor check, VAT/UID & expected IBAN", rows: "140" },
  { name: "blacklist", use: "Sanctioned UID & IBAN screening", rows: "20" },
  { name: "paid_invoices", use: "Duplicate invoice number prevention", rows: "632" },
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
  ["abacus", "Abacus", "Direct connector. Not set up yet: ask your Abacus partner.", true],
];
