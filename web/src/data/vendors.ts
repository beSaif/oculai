import type { Currency } from "@/lib/types";

/** A row in the vendor's bank-details change history. `request` = an open change request. */
export interface BankChange {
  d: string;
  what: string;
  iban: string;
  src: string;
  check: string;
  st: "verified" | "superseded" | "request";
}

export interface VendorPo {
  id: string;
  desc: string;
  cur: Currency;
  approved: number;
  used: number;
}

/** [number, date, total, status?] of an invoice paid before this batch. */
export type PastInvoice = readonly [string, string, number, string?];

export interface VendorRecord {
  vid: string;
  name: string;
  cc: string;
  city: string;
  category: string;
  since: string;
  uid: string;
  address: string;
  phone: string;
  email: string;
  terms: string;
  iban: string;
  bank: string;
  verified: string;
  /** Invoices paid or released per quarter of 2026. */
  n2026: readonly [number, number, number, number];
  /** Spend per quarter of 2026, CHF (EUR at 0.94). */
  spend: readonly [number, number, number, number];
  eur?: boolean;
  pos: VendorPo[];
  noPoNote?: string;
  history: BankChange[];
  past: PastInvoice[];
}

/** A supplier that only appears on an invoice. */
export interface UnknownVendor {
  vid: null;
  name: string;
  cc: string;
  city: string;
  unknown: true;
}

export type VendorEntry = VendorRecord | UnknownVendor;

const onb = (d: string, iban: string): BankChange => ({
  d,
  what: "IBAN set at onboarding",
  iban,
  src: "Onboarding form + bank letter on letterhead",
  check: "Call-back to number on file · M. Rochat",
  st: "verified",
});

/** Read-only mirror of the company vendor master (mock). Spend = paid + released, CHF; EUR at 0.94. */
export const VENDORS: VendorEntry[] = [
  { vid: "V-0214", name: "Müller Elektro AG", cc: "CH", city: "Münchenstein", category: "Electrical installations", since: "2019", uid: "CHE-105.873.221 MWST", address: "Industriestrasse 14, 4142 Münchenstein", phone: "+41 61 411 22 30", email: "buchhaltung@mueller-elektro.ch", terms: "30 days net", iban: "CH93 0076 2011 6238 5295 7", bank: "Basler Kantonalbank", verified: "11.06.2024", n2026: [3, 2, 3, 1], spend: [10450.2, 8120.0, 12980.5, 4872.35],
    pos: [{ id: "PO-88123", desc: "LED retrofit, building B", cur: "CHF", approved: 15000, used: 6200 }],
    history: [{ d: "2024-06-11", what: "IBAN changed", iban: "CH93 0076 2011 6238 5295 7", src: "Letter on company letterhead (post)", check: "Call-back to +41 61 411 22 30 · M. Rochat", st: "verified" }, { d: "2019-04-02", what: "IBAN set at onboarding", iban: "CH71 0900 0000 4011 2210 6", src: "Onboarding form + bank letter", check: "Call-back to number on file · M. Rochat", st: "superseded" }],
    past: [["RE-2026-0388", "2026-10-21", 3980.0], ["RE-2026-0350", "2026-09-18", 5120.5]] },
  { vid: "V-0377", name: "Bureau Lemaire SA", cc: "CH", city: "Genève", category: "Legal advisory", since: "2023", uid: "CHE-221.908.443 TVA", address: "Rue du Rhône 42, 1204 Genève", phone: "+41 22 318 44 10", email: "comptabilite@bureau-lemaire.ch", terms: "30 days net (invoice F-7781 asks for 7)", iban: "CH21 0900 0000 1520 4441 0", bank: "PostFinance AG", verified: "14.03.2023", n2026: [2, 2, 3, 1], spend: [14200.0, 9800.0, 11600.0, 3100.0],
    pos: [{ id: "PO-87990", desc: "Legal advisory retainer 2026", cur: "CHF", approved: 50000, used: 34600 }],
    history: [{ d: "2026-12-02", what: "IBAN change requested", iban: "CH56 0483 5012 3456 7800 9", src: "Email from comptabilite@bureau-lemaire-sa.ch", check: "Not verified", st: "request" }, onb("2023-03-14", "CH21 0900 0000 1520 4441 0")],
    past: [["F-7702", "2026-10-29", 11600.0], ["F-7655", "2026-10-02", 3100.0]] },
  { vid: "V-0502", name: "Tipografia Ticino Sagl", cc: "CH", city: "Lugano", category: "Print and brochures", since: "2021", uid: "CHE-330.114.902 IVA", address: "Via Nassa 5, 6900 Lugano", phone: "+41 91 922 30 17", email: "amministrazione@tipografia-ticino.ch", terms: "30 days net", iban: "CH44 3199 9123 0008 8901 2", bank: "BancaStato", verified: "08.02.2021", n2026: [2, 1, 2, 1], spend: [1960.0, 980.0, 2450.0, 980.0],
    pos: [{ id: "PO-87652", desc: "Brochures and flyers 2026", cur: "CHF", approved: 6000, used: 6370 - 980 }],
    history: [onb("2021-02-08", "CH44 3199 9123 0008 8901 2")],
    past: [["FT 2026/118", "2026-11-03", 980.0, "Paid 12.11.2026 (P-55120)"], ["FT 2026/097", "2026-09-30", 1470.0]] },
  { vid: "V-0611", name: "Nordic Cloud Ltd", cc: "IE", city: "Dublin", category: "Cloud hosting", since: "2022", uid: "IE 9823411K", address: "18 Fitzwilliam Square, Dublin 2", phone: "+353 1 556 0140", email: "billing@nordiccloud.ie", terms: "30 days net, reverse charge", iban: "IE29 AIBK 9311 5212 3456 78", bank: "AIB", verified: "19.01.2022", n2026: [3, 3, 3, 3], spend: [6063.0, 6063.0, 6063.0, 6063.0], eur: true,
    pos: [{ id: "PO-88201", desc: "Managed hosting 2026, EUR 2'150 a month", cur: "EUR", approved: 25800, used: 25800 }],
    history: [onb("2022-01-19", "IE29 AIBK 9311 5212 3456 78")],
    past: [["INV-54870", "2026-11-01", 2150.0, "Paid"], ["INV-54712", "2026-10-01", 2150.0]] },
  { vid: "V-0388", name: "Alpenfrisch GmbH", cc: "CH", city: "Zürich", category: "Catering", since: "2024", uid: "CHE-445.019.270 MWST", address: "Bahnhofplatz 3, 8001 Zürich", phone: "+41 44 210 66 80", email: "rechnung@alpenfrisch.ch", terms: "15 days net", iban: "CH10 0070 0110 0045 2201 9", bank: "Zürcher Kantonalbank", verified: "03.05.2024", n2026: [1, 0, 1, 1], spend: [2400.0, 0, 3150.0, 0],
    pos: [{ id: "PO-88054", desc: "Catering, team event 12 Dec", cur: "CHF", approved: 3000, used: 0 }],
    history: [onb("2024-05-03", "CH10 0070 0110 0045 2201 9")],
    past: [["2026-2981", "2026-09-12", 3150.0]] },
  { vid: "V-0102", name: "Swisscom (Schweiz) AG", cc: "CH", city: "Worblaufen", category: "Telecom", since: "2016", uid: "CHE-101.654.423 MWST", address: "Alte Tiefenaustrasse 6, 3048 Worblaufen", phone: "+41 58 221 99 11", email: "rechnungen@swisscom.ch", terms: "30 days, standing order SO-2024-07", iban: "CH38 0900 0000 3000 0120 4", bank: "PostFinance AG", verified: "22.07.2024", n2026: [3, 3, 3, 2], spend: [3868.2, 3902.1, 3856.8, 2558.6],
    pos: [], noPoNote: "No purchase orders: billed under standing order agreement SO-2024-07. The check compares each bill with the last 6 months (within 5%).",
    history: [{ d: "2024-07-22", what: "IBAN changed with new agreement", iban: "CH38 0900 0000 3000 0120 4", src: "Signed agreement SO-2024-07", check: "Call-back to account manager · M. Rochat", st: "verified" }],
    past: [["7310-2211-47", "2026-10-31", 1271.1], ["7310-2211-46", "2026-09-30", 1287.5]] },
  { vid: "V-0733", name: "Garage Rossi SA", cc: "CH", city: "Bellinzona", category: "Fleet service", since: "2020", uid: "CHE-287.440.119 IVA", address: "Via San Gottardo 88, 6500 Bellinzona", phone: "+41 91 825 14 02", email: "ufficio@garagerossi.ch", terms: "30 days net", iban: "CH62 0076 4301 2288 1900 4", bank: "BancaStato", verified: "16.09.2020", n2026: [1, 0, 1, 1], spend: [610.0, 0, 1180.4, 0],
    pos: [{ id: "PO-88310", desc: "Fleet service Q4", cur: "CHF", approved: 2500, used: 0 }],
    history: [onb("2020-09-16", "CH62 0076 4301 2288 1900 4")],
    past: [["R-512", "2026-08-14", 1180.4]] },
  { vid: "V-0419", name: "Imprimerie Vaudoise SA", cc: "CH", city: "Renens", category: "Print and annual report", since: "2018", uid: "CHE-198.552.307 TVA", address: "Chemin du Closel 5, 1020 Renens", phone: "+41 21 637 20 50", email: "facturation@imprimerie-vaudoise.ch", terms: "30 days net", iban: "CH17 0076 7000 5512 3344 9", bank: "BCV", verified: "27.11.2018", n2026: [2, 0, 2, 1], spend: [5215.0, 0, 4890.0, 0],
    pos: [{ id: "PO-88233", desc: "Annual report print run", cur: "CHF", approved: 6000, used: 0 }],
    history: [onb("2018-11-27", "CH17 0076 7000 5512 3344 9")],
    past: [["22610", "2026-08-29", 4890.0]] },
  { vid: "V-0590", name: "CleanTeam Basel GmbH", cc: "CH", city: "Basel", category: "Facility cleaning", since: "2022", uid: "CHE-412.880.613 MWST", address: "Güterstrasse 120, 4053 Basel", phone: "+41 61 361 70 70", email: "office@cleanteam-basel.ch", terms: "15 days net", iban: "CH05 0077 0252 6611 4002 1", bank: "Basler Kantonalbank", verified: "01.10.2022", n2026: [3, 3, 3, 2], spend: [6480.0, 6480.0, 6480.0, 4320.0],
    pos: [{ id: "PO-88150", desc: "Office cleaning Oct 2026 – Sep 2027, 12 × CHF 2'160", cur: "CHF", approved: 25920, used: 4320 }],
    history: [onb("2022-10-01", "CH05 0077 0252 6611 4002 1")],
    past: [["CT-10-2026", "2026-10-31", 2160.0], ["CT-09-2026", "2026-09-30", 2160.0]] },
  { vid: "V-0288", name: "Hotel Les Trois Rois", cc: "CH", city: "Basel", category: "Hotel and events", since: "2017", uid: "CHE-105.996.372 TVA", address: "Blumenrain 8, 4001 Basel", phone: "+41 61 555 50 50", email: "facturation@troisrois-basel.ch", terms: "30 days net", iban: "CH81 0483 5000 7744 2100 0", bank: "UBS Switzerland AG", verified: "05.04.2017", n2026: [1, 2, 1, 1], spend: [4200.0, 6810.5, 2980.0, 3120.8],
    pos: [{ id: "PO-88099", desc: "Client event rooms, November", cur: "CHF", approved: 3500, used: 3120.8 }],
    history: [onb("2017-04-05", "CH81 0483 5000 7744 2100 0")],
    past: [["88107", "2026-09-19", 2980.0]] },
  { vid: "V-0150", name: "Bürobedarf Meier AG", cc: "CH", city: "Liestal", category: "Office supplies", since: "2015", uid: "CHE-109.321.774 MWST", address: "Rheinstrasse 21, 4410 Liestal", phone: "+41 61 921 40 40", email: "verkauf@meier-buero.ch", terms: "30 days net", iban: "CH29 0076 9016 1101 7742 3", bank: "Basellandschaftliche Kantonalbank", verified: "12.01.2015", n2026: [4, 3, 4, 3], spend: [1230.4, 980.1, 1410.7, 812.3],
    pos: [{ id: "PO-88290", desc: "Office supplies Q4", cur: "CHF", approved: 2000, used: 400 }],
    history: [onb("2015-01-12", "CH29 0076 9016 1101 7742 3")],
    past: [["4402", "2026-11-03", 400.0], ["4318", "2026-10-02", 386.2]] },
  { vid: null, name: "DataForge GmbH", cc: "DE", city: "Berlin", unknown: true },
];

/** Vendor with the open IBAN change request in the mock data. */
export const BANK_CHANGE_VID = "V-0377";
