"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useAssistantScreen } from "@/components/assistant/screen";
import { ArrowRight, Ban, BD, BP, BS, Check, ChevLeft, ChevRight, Svg } from "@/components/ui";
import { DOC_FIELDS, findDoc, reasonOf, reviewOrder, sourceLabel, vendorId, viewOf, type DocCheck, type DocField } from "@/lib/dataset";
import { boxesOf, hasPhoto } from "@/lib/doc-boxes";
import { useReviewOrder } from "@/lib/inbox-order";
import { datasetActions, useDataset } from "@/lib/dataset-store";
import { dmy, fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import { DocFields } from "./DocFields";
import { DocPages } from "./DocPages";

const CARD = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-5 py-4";
const H2 = "m-0 text-[15px] leading-6 font-medium text-ink";
const MAIN = "box-border inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-5 text-[14px] font-medium";
const QUIET = "min-h-9 border-0 bg-transparent p-0 text-[13px] font-medium text-muted underline decoration-[rgba(23,23,23,0.25)] underline-offset-[3px] hover:text-ink";
const SEG = "flex gap-0.5 rounded-lg border border-line-strong p-0.5";
const seg = (on: boolean) => `min-h-8 rounded-md border-0 px-3 text-[13px] font-medium ${on ? "bg-ink text-white" : "bg-transparent text-body"}`;
const WORD = { pay: ["Pay", "#166534"], not_pay: ["Don’t pay", "#b42318"] } as const;

/** The detail screen for a real train or test invoice: the PDF, what was read, the checks and the decision. */
export function DatasetDetail({ id }: { id: string }) {
  const S = useDataset();
  const router = useRouter();
  const [mode, setMode] = useState<"original" | "parsed">("original");
  const [tab, setTab] = useState<"checks" | "fields">("checks");
  const [photo, setPhoto] = useState(false);
  const [zoom, setZoom] = useState(100);
  // Kept with the invoice they belong to, so Previous / Next start clean.
  const [selAt, setSelAt] = useState<{ id: string; k: DocField } | null>(null);
  const [missingAt, setMissingAt] = useState<string | null>(null);

  const doc = findDoc(id);
  // Previous / Next follow the inbox as it was last shown; opened from elsewhere, vendor then date.
  const fallback = useMemo(() => (doc ? reviewOrder(doc.split) : []), [doc]);
  const order = useReviewOrder(id, fallback);
  // The assistant sees which invoice is open and can select a field or switch the views.
  useAssistantScreen({
    id: `invoice:${id}`,
    label: `Invoice · ${doc ? (S.edits[id]?.name ?? (doc.rec.truth ?? doc.rec.model).issuer.name ?? id) : id}`,
    snapshot: () => ({ invoice_id: id, document_view: mode, panel: tab, selected_field: selAt?.id === id ? selAt.k : null }),
    handle: (cmd) => {
      if (cmd.mode === "original" || cmd.mode === "parsed") setMode(cmd.mode);
      if (cmd.panel === "checks" || cmd.panel === "fields") setTab(cmd.panel);
      const k = DOC_FIELDS.find((x) => x.k === cmd.field)?.k;
      if (k) {
        setSelAt({ id, k });
        if (cmd.panel !== "checks") setTab("fields");
      }
    },
  });
  if (!doc) return null;

  const v = viewOf(doc.rec, doc.split, S.edits[id]);
  const boxes = boxesOf(id);
  const pagesOk = !!boxes && missingAt !== id;
  const sel = selAt?.id === id ? selAt.k : null;
  const select = (k: DocField) => setSelAt({ id, k });
  const pick = (k: DocField) => {
    select(k);
    setTab("fields");
  };
  const nBoxed = boxes ? (Object.keys(boxes.f) as DocField[]).filter((k) => v.base[k] != null).length : 0;
  const nValues = Object.values(v.base).filter((x) => x != null).length;
  const f = v.flat;
  const pos = order.indexOf(id);
  const prevId = pos > 0 ? order[pos - 1] : null;
  const nextId = pos < order.length - 1 ? order[pos + 1] : null;
  const go = (to: string) => router.push(routes.invoice(to));
  const dec = S.dec[id];
  const train = v.split === "train";
  const cur = f.currency ?? "";
  const [word, ink] = WORD[v.decision];
  const rec = v.decision === "pay" ? "released" : "blocked";

  const tb = `inline-flex min-h-9 items-center gap-1 rounded-lg border border-solid bg-white text-[13px] font-medium disabled:cursor-not-allowed ${BS}`;
  const tbOn = "border-line-strong text-body";
  const tbOff = "border-[#e5e5e5] text-[#d4d4d4]";

  return (
    <main className="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-12 text-[14px] leading-5 text-body max-[640px]:p-4">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-[13px] leading-5 text-muted">
        <Link className="lnk" href={routes.inbox}>
          Inbox
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-body">
          {f.name ?? "No vendor name"} · {f.number ?? "no number"}
        </span>
      </nav>

      <div className="mt-2 mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="m-0 text-[24px] leading-8 font-medium text-ink">
            {f.name ?? "No vendor name"} <span className="font-normal text-muted">· {f.number ?? "no number"}</span>
          </h1>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
            <span>
              {sourceLabel(v.split)} · {train ? "answer known" : "model answer only"}
            </span>
            <span className="font-mono text-[12px]">{id}.pdf</span>
            <span>
              {v.rec.pages} {v.rec.pages === 1 ? "page" : "pages"}
            </span>
            <span>{v.vendor ? `Vendor ${vendorId(v.vendor.vendor_key)}` : "Not in the company database"}</span>
          </div>
        </div>
        <div className="text-[13px] text-muted">
          {pos + 1} of {order.length}
        </div>
      </div>

      <div className="grid items-start gap-6 [grid-template-columns:minmax(0,3fr)_minmax(0,2fr)] max-[960px]:[grid-template-columns:minmax(0,1fr)]">
        <section aria-label="Document" className="flex min-w-0 flex-col gap-3">
          <div role="toolbar" aria-label="Document" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-2 py-1.5">
            <div className="flex items-center gap-1">
              <button className={`${tb} pr-3 pl-2 ${prevId ? tbOn : tbOff}`} onClick={() => prevId && go(prevId)} disabled={!prevId} aria-label="Previous invoice">
                <ChevLeft />
                Previous
              </button>
              <button className={`${tb} pr-2 pl-3 ${nextId ? tbOn : tbOff}`} onClick={() => nextId && go(nextId)} disabled={!nextId} aria-label="Next invoice">
                Next
                <ChevRight />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {mode === "original" && pagesOk && boxes && hasPhoto(boxes) && (
                <div role="group" aria-label="Page as" className={SEG}>
                  <button onClick={() => setPhoto(false)} aria-pressed={!photo} className={seg(!photo)}>
                    Straightened
                  </button>
                  <button onClick={() => setPhoto(true)} aria-pressed={photo} className={seg(photo)}>
                    Photo
                  </button>
                </div>
              )}
              {mode === "original" && pagesOk && (
                <div role="group" aria-label="Zoom" className={SEG}>
                  {[100, 150, 200].map((z) => (
                    <button key={z} onClick={() => setZoom(z)} aria-pressed={zoom === z} className={`num min-w-11 ${seg(zoom === z)}`}>
                      {z}%
                    </button>
                  ))}
                </div>
              )}
              <div role="group" aria-label="Show" className={SEG}>
                <button onClick={() => setMode("original")} aria-pressed={mode === "original"} className={seg(mode === "original")}>
                  Original
                </button>
                <button onClick={() => setMode("parsed")} aria-pressed={mode === "parsed"} className={seg(mode === "parsed")}>
                  Parsed
                </button>
              </div>
            </div>
          </div>

          {mode === "original" && pagesOk && boxes ? (
            <>
              <div aria-label="Legend" className="flex flex-wrap gap-x-5 gap-y-2 px-1 text-[12px] leading-4 text-muted">
                <span className="flex items-center gap-2">
                  <span aria-hidden="true" className="box-border h-2.5 w-[18px] rounded-[2px] border border-[#b45309] bg-[#fde68a]" />
                  Where a value was read
                </span>
                <span className="flex items-center gap-2">
                  <span aria-hidden="true" className="box-border h-2.5 w-[18px] rounded-[2px] border-2 border-[#b42318]" />
                  A check failed on it
                </span>
                {train && (
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="box-border h-2.5 w-[18px] rounded-[2px] border-[1.5px] border-dashed border-[#c2410c] bg-[#fde68a]" />
                    The model read it differently
                  </span>
                )}
                <span>
                  {nBoxed} of {nValues} values found on the page · click one to select it
                </span>
                <a className="lnk ml-auto" href={`/api/docs/${id}`} target="_blank" rel="noreferrer">
                  Open the PDF
                </a>
              </div>
              <div className="box-border h-[calc(100vh-240px)] min-h-[560px] overflow-auto rounded-lg border border-[rgba(23,23,23,0.10)] bg-hover px-5 py-6">
                <DocPages key={id} v={v} boxes={boxes} photo={photo} zoom={zoom} sel={sel} onPick={pick} onMissing={() => setMissingAt(id)} />
              </div>
            </>
          ) : mode === "original" ? (
            <>
              <p className="m-0 px-1 text-[12px] leading-4 text-muted">
                The page images and value positions are not built on this machine, so values are not marked on the page. Run{" "}
                <span className="font-mono">make web-layout</span> in the repo root.
              </p>
              <iframe
                key={id}
                title={`Original invoice ${id}.pdf`}
                src={`/api/docs/${id}#view=FitH&navpanes=0`}
                className="box-border block h-[calc(100vh-220px)] min-h-[560px] w-full rounded-lg border border-[rgba(23,23,23,0.10)] bg-hover"
              />
            </>
          ) : (
            <div className="box-border rounded-lg border border-[rgba(23,23,23,0.10)] bg-hover px-5 py-6">
              <article aria-label="Parsed invoice" className="mx-auto box-border w-full max-w-[640px] bg-white px-8 pt-7 pb-8 shadow-[0_1px_2px_rgba(23,23,23,0.08),0_8px_24px_rgba(23,23,23,0.10)] max-[640px]:px-4">
                <h2 className="m-0 text-[17px] leading-6 font-medium text-ink">Parsed invoice</h2>
                <p className="m-0 mt-0.5 text-[12px] leading-4 text-muted">
                  {train ? "The right answer for" : "What the model read from"} <span className="font-mono">{id}.pdf</span>. Click a value to correct it.
                  {v.edited.length > 0 && ` ${v.edited.length} corrected by you.`}
                </p>
                <DocFields v={v} sectioned sel={sel} onSelect={select} />
              </article>
            </div>
          )}
        </section>

        <div className="sticky top-6 flex min-w-0 flex-col gap-4 max-[960px]:static">
          <div role="tablist" aria-label="Invoice details" className="flex gap-1 rounded-[10px] bg-hover p-1">
            {(
              [
                ["checks", `Checks ${v.checks.filter((c) => c.st === "pass").length}/${v.checks.length}`],
                ["fields", "Extracted fields"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`min-h-9 flex-1 rounded-lg border-0 text-[13px] font-medium ${tab === key ? "bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "bg-transparent text-muted"}`}
              >
                {label}
              </button>
            ))}
          </div>

          <div role="tabpanel" className="max-h-[calc(100vh-360px)] min-h-[200px] overflow-auto rounded-lg">
            {tab === "checks" ? (
              <section aria-labelledby="dchk-h" className={CARD}>
                <h2 id="dchk-h" className={H2}>
                  Checks against the company database
                </h2>
                <ul className="m-0 mt-2 list-none p-0">
                  {v.checks.map((c) => (
                    <CheckLine key={c.key} c={c} />
                  ))}
                </ul>
              </section>
            ) : (
              <section aria-labelledby="dfld-h" className={CARD}>
                <h2 id="dfld-h" className={H2}>
                  Extracted fields
                </h2>
                <div className={`mb-2 text-[12px] leading-4 ${v.diffs.length ? "text-[#b42318]" : "text-muted"}`}>
                  {train
                    ? v.diffs.length
                      ? `The model read ${v.diffs.length} of 15 fields differently from the answer`
                      : "The model read all 15 fields as in the answer"
                    : "15 fields, as read by the model"}
                </div>
                <DocFields v={v} boxes={pagesOk ? boxes : undefined} sel={sel} onSelect={select} />
              </section>
            )}
          </div>

          <section aria-labelledby="ddec-h" className={CARD}>
            <h2 id="ddec-h" className={H2}>
              {dec ? "Decision" : v.rechecked ? "Re-checked after your correction" : train ? "Answer" : "Model recommendation"}
            </h2>
            {dec ? (
              <div role="status" className="mt-2">
                <div className="text-[22px] leading-8 font-medium" style={{ color: dec === "released" ? "#166534" : "#b42318" }}>
                  {dec === "released" ? "Released" : "Blocked"}
                </div>
                <div className="text-[13px] leading-5 text-muted">by you{dec !== (v.decision === "pay" ? "released" : "blocked") ? " · against the recommendation" : ""}</div>
                {nextId && (
                  <button className={`${MAIN} mt-4 border border-ink bg-ink text-white ${BP}`} onClick={() => go(nextId)}>
                    Next invoice
                    <ArrowRight size={16} />
                  </button>
                )}
                <div className="mt-2 flex justify-center">
                  <button className={QUIET} onClick={() => datasetActions.decide(id, null)}>
                    Reopen
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
                  <div className="min-w-0">
                    <div className="text-[22px] leading-8 font-medium" style={{ color: ink }}>
                      {word}
                    </div>
                    <div className={`text-[13px] leading-5 ${v.decision === "not_pay" ? "text-[#b42318]" : "text-muted"}`}>{reasonOf(v)}</div>
                  </div>
                  <div className="text-right">
                    <div className="num text-[17px] leading-6 font-medium whitespace-nowrap text-ink">{f.total == null ? "No total" : `${cur} ${fmt(Number(f.total))}`}</div>
                    <div className="num text-[13px] leading-5 whitespace-nowrap text-muted">{f.due_on ? `due ${dmy(f.due_on)}` : "no due date"}</div>
                  </div>
                </div>
                {train && !v.rechecked && (
                  <p className={`m-0 mt-2 text-[13px] leading-5 ${v.modelWrong ? "font-medium text-[#b42318]" : "text-muted"}`}>
                    {v.modelWrong
                      ? `The model said ${WORD[v.rec.modelDisp][0]}. That is wrong.`
                      : `The model also said ${WORD[v.rec.modelDisp][0]}.`}
                  </p>
                )}
                {v.decision === "pay" ? (
                  <button className={`${MAIN} mt-4 border border-ink bg-ink text-white ${BP}`} onClick={() => datasetActions.decide(id, "released", rec)}>
                    <ArrowRight size={16} />
                    Release payment
                  </button>
                ) : (
                  <button className={`${MAIN} mt-4 border border-[#b42318] bg-[#b42318] text-white ${BD}`} onClick={() => datasetActions.decide(id, "blocked", rec)}>
                    <Ban size={16} />
                    Block &amp; flag
                  </button>
                )}
                <div className="mt-2 flex justify-center">
                  <button className={QUIET} onClick={() => datasetActions.decide(id, v.decision === "pay" ? "blocked" : "released", rec)}>
                    {v.decision === "pay" ? "Block instead" : "Release anyway"}
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

function CheckLine({ c }: { c: DocCheck }) {
  const tone = c.st === "fail" ? "text-[#b42318]" : "text-ink";
  return (
    <li className="flex items-start gap-2.5 border-t border-[rgba(23,23,23,0.06)] py-2">
      <span className="flex h-5 w-[18px] flex-none items-center">
        {c.st === "pass" && <Check stroke="#166534" label="Pass" />}
        {c.st === "fail" && (
          <Svg size={18} stroke="#b42318" join={false} label="Fail">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </Svg>
        )}
        {c.st === "skip" && (
          <Svg size={18} stroke="#525252" join={false} label="Not run">
            <path d="M6 12h12" />
          </Svg>
        )}
      </span>
      <span className="min-w-0">
        <span className={`block text-[13px] leading-5 font-medium ${tone}`}>{c.label}</span>
        <span className="block text-[12px] leading-[18px] [overflow-wrap:anywhere] text-body">{c.detail}</span>
      </span>
    </li>
  );
}
