import { COMPANY_DB, docsOf, vendorId, viewOf, type Blacklisted, type DocView, type Paid, type Vendor } from "@/lib/dataset";
import type { DatasetState } from "@/lib/dataset-store";

/* ---------- the company database: static, indexed once ---------- */

const BL_UID = new Map(COMPANY_DB.blacklist.map((b) => [b.uid, b]));
const BL_IBAN = new Map(COMPANY_DB.blacklist.map((b) => [b.iban, b]));

/** The blacklist entry that matches a vendor's UID or IBAN on file, if any. */
export const blacklistOf = (v: Vendor): Blacklisted | undefined =>
  BL_UID.get(v.uid) ?? (v.iban ? BL_IBAN.get(v.iban) : undefined);

const PAID_BY_KEY = new Map<number, Paid[]>();
for (const p of COMPANY_DB.paid) {
  const list = PAID_BY_KEY.get(p.vendor_key);
  if (list) list.push(p);
  else PAID_BY_KEY.set(p.vendor_key, [p]);
}
PAID_BY_KEY.forEach((list) => list.sort((a, b) => (a.paid_on < b.paid_on ? 1 : a.paid_on > b.paid_on ? -1 : 0)));

/** Past payments of a vendor, newest first. */
export const paidOf = (v: Vendor): readonly Paid[] => PAID_BY_KEY.get(v.vendor_key) ?? [];

/** Fallback names; English keys, translated where shown. */
export const NO_NAME_ON_FILE = "No name on file";
export const NO_NAME_ON_INVOICE = "No name on the invoice";

export interface VendorEntry {
  v: Vendor;
  id: string;
  name: string;
  bl: Blacklisted | undefined;
  /** Lower-case text the search runs against. */
  hay: string;
}

export const VENDOR_ENTRIES: readonly VendorEntry[] = COMPANY_DB.vendors
  .map((v) => {
    const id = vendorId(v.vendor_key);
    const name = v.name ?? NO_NAME_ON_FILE;
    return { v, id, name, bl: blacklistOf(v), hay: `${name} ${id} ${v.uid}`.toLowerCase() };
  })
  .sort((a, b) => (a.v.name == null ? 1 : 0) - (b.v.name == null ? 1 : 0) || a.name.localeCompare(b.name));

const ENTRY_BY_ID = new Map(VENDOR_ENTRIES.map((e) => [e.id, e]));
export const entryOf = (id: string) => ENTRY_BY_ID.get(id);

export const BLACKLISTED_COUNT = VENDOR_ENTRIES.filter((e) => e.bl).length;

/** Selection key of the "Unknown vendors" entry. */
export const UNKNOWN = "unknown";

/* ---------- the current data set's invoices, indexed per vendor ---------- */

export interface UnknownGroup {
  name: string;
  /** UIDs as read on the invoices; empty when none had one. */
  uids: string[];
  docs: DocView[];
}

export interface DocIndex {
  views: DocView[];
  byVendor: Map<number, DocView[]>;
  unknown: UnknownGroup[];
  unknownCount: number;
}

const byDate = (a: DocView, b: DocView) => ((a.flat.issued_on ?? "") < (b.flat.issued_on ?? "") ? 1 : -1);

/** Invoices matched to a vendor by UID, as the checks do; the rest grouped by the name on the invoice. */
export function indexDocs(S: Pick<DatasetState, "source" | "edits" | "policy">): DocIndex {
  const views = docsOf(S.source).map((rec) => viewOf(rec, S.source, S.edits[rec.id], S.policy));
  const byVendor = new Map<number, DocView[]>();
  const groups = new Map<string, UnknownGroup>();
  for (const d of views) {
    if (d.vendor) {
      const list = byVendor.get(d.vendor.vendor_key);
      if (list) list.push(d);
      else byVendor.set(d.vendor.vendor_key, [d]);
      continue;
    }
    const name = d.flat.name?.trim() || NO_NAME_ON_INVOICE;
    let g = groups.get(name);
    if (!g) groups.set(name, (g = { name, uids: [], docs: [] }));
    g.docs.push(d);
    if (d.flat.uid && !g.uids.includes(d.flat.uid)) g.uids.push(d.flat.uid);
  }
  byVendor.forEach((list) => list.sort(byDate));
  const unknown = [...groups.values()].sort((a, b) => b.docs.length - a.docs.length || a.name.localeCompare(b.name));
  unknown.forEach((g) => g.docs.sort(byDate));
  return { views, byVendor, unknown, unknownCount: views.length - [...byVendor.values()].reduce((a, l) => a + l.length, 0) };
}

/** The UID of an unknown group on the blacklist, if any of its invoices carries one. */
export const blacklistOfGroup = (g: UnknownGroup): Blacklisted | undefined => {
  for (const u of g.uids) {
    const b = BL_UID.get(u);
    if (b) return b;
  }
  for (const d of g.docs) {
    const b = d.flat.iban ? BL_IBAN.get(d.flat.iban) : undefined;
    if (b) return b;
  }
  return undefined;
};

/** How many of these invoices are not to be paid. */
export const notPayCount = (docs: readonly DocView[] | undefined) => (docs ? docs.filter((d) => d.decision !== "pay").length : 0);

export const plainReason = (r: string) => r.replace(/_/g, " ");
export const groupIban = (s: string) => s.replace(/(.{4})(?=.)/g, "$1 ");
