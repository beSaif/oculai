export type InboxTab = "all" | "pay" | "dontpay" | "wrong";

/** Saved views above the table. The train set adds "Model wrong". */
export const INBOX_TABS: ReadonlyArray<readonly [InboxTab, string]> = [
  ["all", "All"],
  ["pay", "Pay"],
  ["dontpay", "Don’t pay"],
];

/** Shown when a tab has no rows and no search is active. */
export const TAB_EMPTY: Record<InboxTab, string> = {
  all: "No invoices yet.",
  pay: "No invoices marked Pay.",
  dontpay: "No invoices marked Don’t pay.",
  wrong: "The model got every decision right.",
};

export const CSV_FILE = "invoices.csv";
