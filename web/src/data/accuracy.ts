/**
 * Verified evaluation metrics for Apertus-8B-Artificialy.
 */

export const EVAL_N = 400;

export const CONFUSION = {
  payTruth: 168,
  notPayTruth: 232,
  tp: 167,
  fn: 1,
  fp: 0,
  tn: 232,
  exactDecision: 399,
  decisionAccPct: "99.8%",
  falsePayPct: "0.0%",
  falseBlockPct: "0.3%",
  extractionScore: 0.9982,
  classificationScore: 0.9970,
  cvLeaderboardScore: 0.9953,
} as const;

/** Invoices per detected document language across 400 evaluation invoices: DE, FR, IT, EN. */
export const LANG_WEIGHTS = [130, 65, 93, 112] as const;

export interface OperatingPoint {
  t: string;
  label: string;
  scope: string;
  score: string;
  auto: number;
  err: number;
  fp: number;
  cost: string;
  speed: string;
  note: string;
}

export const OPERATING_POINTS: OperatingPoint[] = [
  {
    t: "Base 8B",
    label: "Apertus-v1.5-8B (Zero-shot)",
    scope: "Unseen OOF n=200",
    score: "0.6245",
    auto: 200,
    err: 50,
    fp: 5,
    cost: "$1.55/1k",
    speed: "—",
    note: "Raw zero-shot 8B struggles on noisy OCR layouts (0.55130 Kaggle Public).",
  },
  {
    t: "AI Only",
    label: "Apertus-8B-Artificialy (no DB rules)",
    scope: "Unseen OOF n=200",
    score: "0.9354",
    auto: 200,
    err: 13,
    fp: 11,
    cost: "$0.79/1k",
    speed: "3,471 docs/hr",
    note: "Reads invoices verbatim (99.75% fields), before deterministic DB & arithmetic checks.",
  },
  {
    t: "On-Prem CPU OCR",
    label: "Apertus-8B-Artificialy + ElsinoreDB",
    scope: "Unseen OOF n=200",
    score: "0.9873",
    auto: 200,
    err: 2,
    fp: 1,
    cost: "$0.84/1k",
    speed: "3,471 docs/hr",
    note: "Pure local pipeline. 11.8s digital / 18.2s scan single-doc E2E (0.98403 Kaggle).",
  },
  {
    t: "Production",
    label: "Apertus-8B-Artificialy (+Header Crops)",
    scope: "Kaggle Public",
    score: "0.99846",
    auto: 100,
    err: 0,
    fp: 0,
    cost: "$1.04/1k",
    speed: "2,784 docs/hr",
    note: "Recommended single-GPU tier: ties GPT-6.1 Sol (0.99838) at 8.8x lower cost.",
  },
  {
    t: "Ensemble",
    label: "Apertus-8B-Artificialy Ensemble",
    scope: "Kaggle Public",
    score: "1.00000",
    auto: 100,
    err: 0,
    fp: 0,
    cost: "~$4.85/1k",
    speed: "Audit batch",
    note: "Maximum-accuracy batch tier used for locked Kaggle leaderboard submission (1.00000).",
  },
];
export const CURRENT_OP_POINT = 3;

/** [label, schema key, exact-match % for DE (130), FR (65), IT (93), EN (112) on 400 CV docs] */
export const FIELDS: ReadonlyArray<readonly [string, string, readonly [number, number, number, number]]> = [
  ["Vendor name", "issuer.name", [100.0, 98.5, 98.9, 100.0]],
  ["Issuer address", "issuer.address", [99.2, 100.0, 100.0, 100.0]],
  ["VAT / UID", "issuer.uid", [99.2, 100.0, 100.0, 100.0]],
  ["Invoice number", "number", [99.2, 100.0, 100.0, 100.0]],
  ["Issue date", "issued_on", [100.0, 100.0, 98.9, 100.0]],
  ["Due date", "due_on", [100.0, 100.0, 100.0, 100.0]],
  ["Currency", "currency", [100.0, 100.0, 100.0, 100.0]],
  ["Subtotal", "subtotal", [100.0, 100.0, 100.0, 100.0]],
  ["Total amount", "total", [100.0, 100.0, 98.9, 100.0]],
  ["IBAN", "payment.iban", [100.0, 100.0, 100.0, 100.0]],
  ["Payment reference", "payment.reference", [100.0, 100.0, 100.0, 99.1]],
];

export interface SourceRow {
  name: string;
  n: number;
  ok: number;
  fields: string;
  cpuPrep: string;
  e2e: string;
}

export const SOURCES: SourceRow[] = [
  { name: "Digital PDF", n: 42, ok: 42, fields: "100.0%", cpuPrep: "0.255 s", e2e: "11.8 s" },
  { name: "Scan / Phone photo", n: 358, ok: 357, fields: "99.8%", cpuPrep: "6.640 s", e2e: "18.2 s" },
];

/** [reason, caught, of] across the 232 not_pay invoices in train 400 */
export const CAUGHT: ReadonlyArray<readonly [string, number, number]> = [
  ["Unknown or missing vendor UID", 92, 92],
  ["VAT, reference & checksum audit", 53, 53],
  ["Duplicate invoice number", 31, 31],
  ["Blacklisted vendor / IBAN", 24, 24],
  ["Missing required field", 22, 22],
  ["IBAN mismatch vs file", 10, 10],
];

export const MODELS = [
  {
    name: "Apertus-8B-Artificialy",
    role: "Finetuned LoRA on Apertus-v1.5-8B (19.05 GB VRAM bs=1 / 43.65 GB bs=24) for 11-field verbatim extraction",
    time: "3,471 docs/hr",
  },
  {
    name: "Apertus-v1.5-8B Base (VAT Audit)",
    role: "Shares loaded 8B weights in VRAM (0 extra memory) to verify subtotal + printed VAT == total",
    time: "11.58 s GPU p50",
  },
  {
    name: "PyMuPDF + PP-OCRv6 + zxing-cpp QR",
    role: "Local CPU text layer, deskewed OCR, and Swiss QR-bill decode — zero external API calls",
    time: "0.26 s / 6.64 s",
  },
] as const;

export const CORRECTIONS = [
  {
    id: "CV-01",
    invoice: "Syrdall Talent S.A. · doc-5d410850c24f",
    said: "Don't pay",
    truth: "Pay",
    cause: "Only error across 400 CV docs (0 false pays); conservatively held for review.",
  },
  {
    id: "OOF-200",
    invoice: "Unseen-Vendor Benchmark (n=200)",
    said: "198 / 200 right",
    truth: "0.9873 score",
    cause: "Strict zero-seen-vendor evaluation at $0.84 per 1,000 docs on 1 GPU.",
  },
  {
    id: "EU-200",
    invoice: "Cross-EU InvoiceBenchmark (n=200)",
    said: "Base 90.5%",
    truth: "Fine-tuned 99.5%",
    cause: "+26.9 pp jump on German 1.234,56 totals; 0 overlap with Swiss training data.",
  },
] as const;
