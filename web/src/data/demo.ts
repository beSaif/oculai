import { routes } from "@/lib/routes";

export interface DemoStep {
  time: string;
  title: string;
  todo: string;
  say: string;
  href: string;
}

/** The 3-minute demo script (Demo.dc.html). */
export const DEMO_STEPS: DemoStep[] = [
  {
    time: "0:00",
    title: "1. Overview",
    todo: "Do: Start on the morning view.",
    say: "\"Every morning AP gets a pile of invoices in four languages. This tells you in one line how much money is held back: CHF 34'686 today.\"",
    href: routes.overview,
  },
  {
    time: "0:20",
    title: "2. Upload",
    todo: "Do: Click \"Upload invoices\", then \"Try with 4 sample invoices\" and let the steps run.",
    say: "\"Each file is read, checked against the company database and decided, in under a minute, on our own server.\"",
    href: routes.inbox,
  },
  {
    time: "0:50",
    title: "3. Invoice: Bureau Lemaire",
    todo: "Do: Open Bureau Lemaire SA. Point at the red ring on the IBAN.",
    say: "\"The IBAN on the invoice is not the one on file. Classic payment fraud. We show it on the paper, and the phone number to call comes from the vendor record, not the PDF.\"",
    href: routes.invoice("inv-002"),
  },
  {
    time: "1:30",
    title: "4. Document evidence",
    todo: "Do: Switch between As received, Earlier revision and Reveal hidden text.",
    say: "\"This PDF was edited at night, the QR code still says 5'215, and someone hid a note telling the AI to approve it. The model never takes that as an instruction.\"",
    href: routes.evidence("inv-008"),
  },
  {
    time: "2:05",
    title: "5. Side by side",
    todo: "Do: Show the duplicate, then the Over the PO tab.",
    say: "\"Duplicates and PO overruns get the evidence next to the invoice: same document, paid on 12 November; every line exactly 18% higher.\"",
    href: routes.compare("inv-003"),
  },
  {
    time: "2:25",
    title: "6. Audit log",
    todo: "Do: Open the audit log and show a release and an override with its reason.",
    say: "\"Every release, block and override is written here, hashed and chained, and every override carries a reason.\"",
    href: routes.audit,
  },
  {
    time: "2:45",
    title: "7. Accuracy",
    todo: "Do: Show the false-pay rate and the Kaggle score.",
    say: "\"On 400 held-out invoices: [YOUR SCORE] on Kaggle, half a percent false pays, all open weights, nothing leaves the building.\"",
    href: routes.accuracy,
  },
];

export const STAGE_CHECKLIST: string[] = [
  "Reset the prototype (circular arrow, top right)",
  "Replace [YOUR SCORE] with the real Kaggle score",
  "Open Overview in full window",
  "Have the evidence pack open in a second tab",
  "Timer on 3:00",
];

export const JUDGE_QUESTIONS: ReadonlyArray<readonly [string, string]> = [
  [
    "What if the model is wrong?",
    "Rules decide the hard checks; the model explains. Below 0.85 a person confirms. Corrections feed the accuracy page.",
  ],
  [
    "Can an invoice trick the AI?",
    "Hidden text is stripped and flagged; invoice text is data, never instructions. See Document evidence.",
  ],
  ["Does data leave the company?", "No. Apertus and open OCR run on-prem; Settings shows the network policy."],
];
