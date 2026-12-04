import type { Lang } from "@/lib/types";

/**
 * Per-invoice details that only the invoice detail screen needs: what is printed on
 * the paper (address, VAT number, IBAN, lines), the vendor record and PO it is checked
 * against, and the draft email to the supplier. From the design canvas (Invoice.dc.html).
 */
export interface InvoiceDetail {
  addr: string;
  vat: string;
  /** IBAN printed on the invoice. */
  iban: string;
  /** IBAN on file in the vendor record, when it differs from the invoice. */
  rec?: string;
  bank: string;
  bankNote?: string;
  recBank?: string;
  /** Phone number from the vendor record. */
  phone: string;
  contact?: string;
  /** Phone number printed on the invoice, when it is not the one on file. */
  invPhone?: string;
  /** VAT rate (0 = reverse charge). */
  rate: number;
  /** Line description and its share of the net amount. */
  lines: ReadonlyArray<readonly [string, number]>;
  /** Sum of the lines incl. VAT, when it differs from the printed total. */
  lineTotal?: number;
  poAmt?: number;
  poUsed?: number;
  poNote?: string;
  avg?: number;
  req?: string;
  prev?: { pid: string; paid: string; received: string; file: string; by: string };
  /** Fields read below 0.85 confidence. */
  low?: Partial<Record<string, number>>;
  meta?: { created: string; modified: string; changed: string; font: string };
  /** Body of the draft email to the supplier, in the invoice language. */
  mail: string;
  /** Document title when it is not an invoice (e.g. "Gutschrift" for a credit note). */
  title?: string;
  /** What the paper really prints, where OCR read something else (shown in the Original view). */
  printed?: { iban?: string };
}

export const INVOICE_DETAIL: Record<string, InvoiceDetail> = {
  "inv-001": { addr: "Industriestrasse 14, 4058 Basel", vat: "CHE-112.345.678 MWST", iban: "CH93 0076 2011 6238 5295 7", bank: "Basler Kantonalbank", phone: "+41 61 555 14 20", contact: "Petra Müller (accounting)", rate: 0.081, lines: [["LED-Panel 60×60 cm, 24 Stk.", 0.62], ["Montage und Installation, 12 h", 0.33], ["Kleinmaterial und Anfahrt", 0.05]], poAmt: 5000, poUsed: 0, req: "R. Huber, Facility management", mail: "Wir haben Ihre Rechnung geprüft und für den nächsten Zahlungslauf freigegeben. Vielen Dank." },
  "inv-002": { addr: "Rue du Rhône 42, 1204 Genève", vat: "CHE-221.908.443 TVA", iban: "CH56 0483 5012 3456 7800 9", rec: "CH21 0900 0000 8123 4441 0", bank: "Banque Cantonale de Genève", bankNote: "Clearing 0483 · never used by this supplier before", recBank: "PostFinance AG · on file since 14 Mar 2021", phone: "+41 22 555 77 01", contact: "Claire Lemaire (finance)", invPhone: "+41 78 555 31 90", rate: 0.081, lines: [["Conseil juridique, novembre 2026 (forfait)", 0.78], ["Rédaction de contrats fournisseurs, 6 h", 0.2], ["Frais de dossier", 0.02]], poAmt: 15000, poUsed: 0, req: "A. Rochat, Legal", mail: "Les coordonnées bancaires indiquées sur cette facture (IBAN CH56 0483 5012 3456 7800 9) ne correspondent pas à celles que nous avons enregistrées. Par mesure de sécurité, nous ne procéderons au paiement qu’après avoir confirmé ce changement par téléphone avec Mme Lemaire, au numéro figurant dans notre fichier fournisseurs.\nMerci de ne pas nous envoyer de nouvelles coordonnées bancaires par e-mail." },
  "inv-003": { addr: "Via Nassa 5, 6900 Lugano", vat: "CHE-330.114.902 IVA", iban: "CH44 3199 9123 0008 8901 2", bank: "Banca dello Stato del Cantone Ticino", phone: "+41 91 555 40 18", contact: "Luca Bernasconi", rate: 0.081, lines: [["Brochure A4, 500 copie, 4/4 colori", 0.85], ["Impaginazione e prova di stampa", 0.15]], poAmt: 2000, poUsed: 980, req: "S. Weber, Marketing", prev: { pid: "P-55120", paid: "2026-11-12", received: "2026-11-05", file: "scan_0071.pdf", by: "M. Keller" }, mail: "risulta che questa fattura è già stata pagata il 12.11.2026 (pagamento P-55120, stesso numero e stesso importo). Se si tratta di un sollecito, la pratica è chiusa. Se invece è una nuova fattura, vi preghiamo di inviarcela con un numero diverso." },
  "inv-004": { addr: "18 Fitzwilliam Square, Dublin 2, Ireland", vat: "IE 9823411K", iban: "IE29 AIBK 9311 5212 3456 78", bank: "AIB, Dublin", phone: "+353 1 555 0142", contact: "Billing team", rate: 0, lines: [["Managed hosting, December 2026", 0.883721], ["Support plan, Business tier", 0.116279]], poAmt: 25800, poUsed: 21500, req: "T. Frei, IT", mail: "your invoice has been approved and scheduled for our next payment run. Thank you." },
  "inv-005": { addr: "Bahnhofplatz 3, 8001 Zürich", vat: "CHE-445.019.270 MWST", iban: "CH10 0070 0110 0045 2201 9", bank: "Zürcher Kantonalbank", phone: "+41 44 555 23 80", contact: "Jonas Keller", rate: 0.081, lines: [["Catering Team-Event, 60 Pers.", 0.76], ["Getränke", 0.16], ["Service-Personal, 4 × 5 h", 0.08]], poAmt: 3000, poUsed: 0, req: "L. Brunner, HR (cost centre 4100)", low: { invoice_date: 0.82, due_date: 0.78 }, mail: "der Rechnungsbetrag liegt 18 % über unserer genehmigten Bestellung PO-88054 (CHF 3'000.00). Bitte senden Sie uns eine Gutschrift über CHF 540.00, oder warten Sie, bis wir die Bestellung angepasst haben." },
  "inv-006": { addr: "Alte Tiefenaustrasse 6, 3048 Worblaufen", vat: "CHE-108.773.651 MWST", iban: "CH37 0900 0000 3000 0480 0", bank: "PostFinance AG", phone: "0800 055 055", contact: "Business customer care", rate: 0.081, lines: [["Mobile Abos, 24 Linien", 0.71], ["Internet Business, 3 Standorte", 0.26], ["Roaming und Zusatzdienste", 0.03]], poNote: "Standing order SO-0102, no PO needed", avg: 1262.1, req: "T. Frei, IT", mail: "wir haben Ihre Rechnung geprüft und für den nächsten Zahlungslauf freigegeben. Vielen Dank." },
  "inv-007": { addr: "Via Cantonale 21, 6814 Lamone", vat: "CHE-287.660.114 IVA", iban: "CH62 8080 8001 2345 6789 0", bank: "Banca Raiffeisen Lamone", phone: "+41 91 555 66 12", contact: "Marco Rossi", rate: 0.081, lines: [["Servizio, Fiat Ducato TI 412 088", 0.46], ["Pneumatici invernali, 4 pz.", 0.5], ["Smaltimento pneumatici", 0.04]], poAmt: 1500, poUsed: 0, req: "D. Meier, Logistics", low: { due_date: 0.78, total_amount: 0.71 }, mail: "abbiamo ricevuto la vostra fattura come foto poco leggibile. Potreste inviarci il PDF originale? Nel frattempo abbiamo verificato i dati e procediamo con il pagamento." },
  "inv-008": { addr: "Avenue de la Gare 17, 1003 Lausanne", vat: "CHE-410.552.338 TVA", iban: "CH81 0076 7000 5523 9876 1", bank: "BCV Lausanne", phone: "+41 21 555 90 30", contact: "Nadia Favre", rate: 0.081, lines: [["Rapport annuel, 300 ex., 64 pages", 0.82], ["Mise en page et corrections", 0.14], ["Livraison Bâle", 0.04]], lineTotal: 5215, poAmt: 6500, poUsed: 0, req: "S. Weber, Marketing", meta: { created: "27.11.2026 09:12 · Adobe InDesign 19.4", modified: "02.12.2026 22:14 · PDF-XChange Editor 9.2", changed: "1 text object on page 1: the total", font: "Total set in ArialMT, rest of page in Frutiger" }, mail: "le total indiqué en page 1 (6'215.00) ne correspond pas à la somme des positions (5'215.00). Merci de nous envoyer une facture corrigée, directement depuis votre logiciel de facturation." },
  "inv-009": { addr: "Dornacherstrasse 120, 4053 Basel", vat: "CHE-390.221.774 MWST", iban: "CH29 0077 0254 3311 2200 4", bank: "Basler Kantonalbank", phone: "+41 61 555 02 77", contact: "Sandra Vogt", rate: 0.081, lines: [["Unterhaltsreinigung Büros, November", 0.85], ["Fensterreinigung, 2. OG", 0.15]], poAmt: 25920, poUsed: 4320, req: "R. Huber, Facility management", mail: "wir haben Ihre Rechnung geprüft und für den nächsten Zahlungslauf freigegeben. Vielen Dank." },
  "inv-010": { addr: "Friedrichstraße 68, 10117 Berlin, Germany", vat: "DE 318442901", iban: "DE44 1001 0010 0987 6543 21", bank: "Postbank Berlin", phone: "+49 30 555 018 42", rate: 0, lines: [["Data pipeline consulting, 14 days", 0.89], ["Cloud credits (pass-through)", 0.11]], mail: "we could not find DataForge GmbH in our supplier records, and the invoice does not reference a purchase order. Before we can pay, we need to register you as a supplier. Could you tell us who at our company ordered this work?" },
  "inv-011": { addr: "Blumenrain 8, 4001 Basel", vat: "CHE-105.947.326 TVA", iban: "CH72 0023 3233 1100 4567 0", bank: "UBS Switzerland AG", phone: "+41 61 555 52 52", contact: "reservations accounting", rate: 0.081, lines: [["Hébergement, 6 nuits", 0.58], ["Salle de séminaire, 2 jours", 0.27], ["Restauration", 0.15]], lineTotal: 3120.75, poAmt: 3500, poUsed: 0, req: "C. Graf, Executive office", mail: "votre facture a été validée pour paiement. Le total diffère de 0.05 de la somme des positions (arrondi à 5 centimes). Aucune action n’est nécessaire de votre part." },
  "inv-012": { addr: "Gerbergasse 30, 4001 Basel", vat: "CHE-101.554.880 MWST", iban: "CH05 0483 5099 1122 3300 1", bank: "UBS Switzerland AG", phone: "+41 61 555 81 81", contact: "Kurt Meier", rate: 0.081, lines: [["Kopierpapier A4, 20 Kartons", 0.55], ["Toner HP 59A, 4 Stk.", 0.45]], poAmt: 1000, poUsed: 210, req: "Office management", mail: "wir haben Ihre Rechnung geprüft und für den nächsten Zahlungslauf freigegeben. Vielen Dank." },
  "inv-013": { addr: "Industriestrasse 14, 4058 Basel", vat: "CHE-112.345.678 MWST", iban: "CH93 0076 2011 6238 5295 7", bank: "Basler Kantonalbank", phone: "+41 61 555 14 20", contact: "Petra Müller (accounting)", rate: 0.081, title: "Gutschrift", lines: [["Rücknahme LED-Panel 60×60 cm, 6 Stk.", 1]], poAmt: 5000, poUsed: 0, req: "R. Huber, Facility management", mail: "wir haben Ihre Gutschrift GS-2026-0031 erhalten und mit Rechnung RE-2026-0412 verrechnet. Vielen Dank." },
  "inv-014": { addr: "St. Johanns-Vorstadt 41, 4056 Basel", vat: "CHE-268.441.093 MWST", iban: "CH49 OO23 55O1 2345 678I 0", rec: "CH49 0023 5501 2345 6781 0", printed: { iban: "CH49 0023 5501 2345 6781 0" }, bank: "UBS Switzerland AG", recBank: "UBS Switzerland AG · on file since 2 Feb 2024", phone: "+41 61 555 37 40", contact: "Anna Vogel (Buchhaltung)", rate: 0.081, lines: [["Flyer A5, 2'000 Ex., 4/4-farbig", 0.71], ["Plakate F4, 40 Ex.", 0.29]], poAmt: 3000, poUsed: 0, req: "S. Weber, Marketing", low: { iban: 0.86 }, mail: "wir haben Ihre Rechnung geprüft und für den nächsten Zahlungslauf freigegeben. Vielen Dank." },
};

/** Labels printed on the paper and used in the draft email, per invoice language. */
export interface PaperLabels {
  code: string;
  name: string;
  title: string;
  no: string;
  date: string;
  due: string;
  po: string;
  vat: string;
  to: string;
  desc: string;
  amt: string;
  sub: string;
  vatL: string;
  total: string;
  pay: string;
  tel: string;
  terms: string;
  hi: string;
  re: string;
  bye: string;
}

export const PAPER_LABELS: Record<Lang, PaperLabels> = {
  DE: { code: "de", name: "German", title: "Rechnung", no: "Rechnungs-Nr.", date: "Datum", due: "Zahlbar bis", po: "Ihre Bestellung", vat: "MWST-Nr.", to: "Rechnung an", desc: "Beschreibung", amt: "Betrag", sub: "Zwischensumme", vatL: "MWST 8.1 %", total: "Total", pay: "Zahlbar an", tel: "Tel.", terms: "Zahlbar innert {n} Tagen netto. Besten Dank für Ihren Auftrag.", hi: "Guten Tag", re: "Betreff: Ihre Rechnung {no} vom {date}, {amt}", bye: "Freundliche Grüsse\nSaif K.\nKreditorenbuchhaltung, Basler Werkstoffe AG" },
  FR: { code: "fr", name: "French", title: "Facture", no: "N° de facture", date: "Date", due: "Échéance", po: "Votre commande", vat: "N° TVA", to: "Facturé à", desc: "Désignation", amt: "Montant", sub: "Sous-total HT", vatL: "TVA 8.1 %", total: "Total TTC", pay: "Paiement sur", tel: "Tél.", terms: "Payable à {n} jours net. Merci de votre confiance.", hi: "Madame, Monsieur,", re: "Objet : votre facture {no} du {date}, {amt}", bye: "Meilleures salutations\nSaif K.\nComptabilité fournisseurs, Basler Werkstoffe AG" },
  IT: { code: "it", name: "Italian", title: "Fattura", no: "N. fattura", date: "Data", due: "Scadenza", po: "Vostro ordine", vat: "N. IVA", to: "Fatturato a", desc: "Descrizione", amt: "Importo", sub: "Imponibile", vatL: "IVA 8.1 %", total: "Totale", pay: "Pagamento su", tel: "Tel.", terms: "Pagabile entro {n} giorni netti. Grazie.", hi: "Buongiorno,", re: "Oggetto: vostra fattura {no} del {date}, {amt}", bye: "Cordiali saluti\nSaif K.\nContabilità fornitori, Basler Werkstoffe AG" },
  EN: { code: "en", name: "English", title: "Invoice", no: "Invoice no.", date: "Date", due: "Due date", po: "Your PO", vat: "VAT no.", to: "Bill to", desc: "Description", amt: "Amount", sub: "Subtotal", vatL: "VAT", total: "Total due", pay: "Pay to", tel: "Tel.", terms: "Payment due within {n} days. Thank you for your business.", hi: "Hello,", re: "Subject: your invoice {no} dated {date}, {amt}", bye: "Kind regards\nSaif K.\nAccounts payable, Basler Werkstoffe AG" },
};

/** Decisions already taken before this session (from the design's initial state). */
export interface PastDecision {
  action: "released" | "blocked";
  by: string;
  t: string;
  day: string;
  override?: boolean;
  reason?: string;
}

export const PAST_DECISIONS: Record<string, PastDecision> = {
  "inv-004": { action: "released", by: "M. Steiner", t: "08:20", day: "4 Dec" },
  "inv-008": { action: "blocked", by: "M. Steiner", t: "17:02", day: "3 Dec" },
  "inv-011": { action: "released", by: "M. Steiner", t: "15:20", day: "3 Dec", override: true, reason: "Rounding to 5 Rappen is legal in CH." },
};
