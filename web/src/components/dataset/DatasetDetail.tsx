"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useAssistantScreen } from "@/components/assistant/screen";
import { ArrowRight, Ban, BD, BP, Check, ChevLeft, ChevRight, Svg } from "@/components/ui";
import { checkLabel, DOC_FIELDS, findDoc, reasonMsg, reviewOrder, rowOf, say, vendorId, viewOf, type DocCheck, type DocField, type DocRecord } from "@/lib/dataset";
import { boxesOf, hasPhoto } from "@/lib/doc-boxes";
import { useReviewOrder } from "@/lib/inbox-order";
import { datasetActions, useDataset } from "@/lib/dataset-store";
import { dmy, fmt } from "@/lib/format";
import { routes } from "@/lib/routes";
import { DetailRiskCard } from "@/components/risk/DetailRiskCard";
import { riskPillClasses } from "@/components/risk/RiskVisuals";
import { DocFields } from "./DocFields";
import { DocIntro, type IntroStage } from "./DocIntro";
import { DocPages } from "./DocPages";
import { StandardSheet } from "./StandardSheet";
import { useT } from "@/lib/i18n";

const CARD = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-5 py-4";
const H2 = "m-0 text-[15px] leading-6 font-medium text-ink";
const MAIN = "box-border inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-5 text-[14px] font-medium";
const QUIET = "min-h-9 border-0 bg-transparent p-0 text-[13px] font-medium text-muted underline decoration-[rgba(23,23,23,0.25)] underline-offset-[3px] hover:text-ink";
const SEG = "flex gap-0.5 rounded-lg border border-line-strong p-0.5";
const seg = (on: boolean) => `min-h-8 rounded-md border-0 text-[13px] font-medium ${on ? "bg-ink text-white" : "bg-transparent text-body"}`;
/** The opening plays in full the first time this session; after that, quicker. */
let introPlayed = false;
const REDUCE = "(prefers-reduced-motion: reduce)";
const onReduce = (cb: () => void) => {
  const m = window.matchMedia(REDUCE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
const ZOOMS = [100, 125, 150, 200];
/** How an uploaded invoice was read, under its title. */
const UPLOAD_NOTE = {
  text: "Uploaded · read from the PDF’s text",
  ocr: "Uploaded · read with local OCR",
  vision: "Uploaded · read by the local vision model",
  none: "Uploaded · local model not reachable, fill in the fields",
} as const;
const WORD = {
  pay: ["Pay", "#166534"],
  not_pay: ["Don’t pay", "#b42318"],
} as const;

/**
 * The detail screen for a real train or test invoice, or one uploaded on this machine: the PDF,
 * what was read, the checks and the decision. `upload` is the stored record of an uploaded
 * invoice, read by the server, so the page shows before the browser has loaded the uploads.
 */
export function DatasetDetail({ id, upload = null }: { id: string; upload?: DocRecord | null }) {
  const S = useDataset();
  const router = useRouter();
  const t = useT();
  const [tab, setTab] = useState<"checks" | "fields">("fields");
  // How the document shows: the page as read (straightened when it was a photo), the photo, or the standard sheet.
  const [look, setLook] = useState<IntroStage>("standard");
  // Opening an invoice plays photo → straightened → standardized once; `introDone` holds the invoice it finished for.
  const [introDone, setIntroDone] = useState<string | null>(null);
  const [stage, setStage] = useState<IntroStage>("photo");
  const reduced = useSyncExternalStore(
    onReduce,
    () => window.matchMedia(REDUCE).matches,
    () => false,
  );
  const [zoom, setZoom] = useState(100);
  // Kept with the invoice they belong to, so Previous / Next start clean.
  const [selAt, setSelAt] = useState<{ id: string; k: DocField } | null>(null);
  const [missingAt, setMissingAt] = useState<string | null>(null);

  const doc = findDoc(id) ?? (upload ? { rec: upload, split: "upload" as const } : undefined);
  useEffect(() => {
    if (upload && findDoc(upload.id)?.split !== "upload") datasetActions.addUploads([upload]);
  }, [upload]);
  const file = doc?.rec.uploaded ? doc.rec.uploaded.name : `${id}.pdf`;
  // Previous / Next follow the inbox as it was last shown; opened from elsewhere, vendor then date.
  const split = doc?.split;
  const nUploads = S.uploads.length;
  const fallback = useMemo(() => (split ? reviewOrder(split) : []), [split, nUploads]); // eslint-disable-line react-hooks/exhaustive-deps -- reviewOrder("upload") changes with the uploads
  const order = useReviewOrder(id, fallback);
  const boxes = boxesOf(id);
  const pagesOk = !!boxes && missingAt !== id;
  const playing = pagesOk && !reduced && introDone !== id;
  const shown: IntroStage = playing ? stage : look;
  const show = (x: IntroStage) => {
    setIntroDone(id);
    setLook(x);
  };
  // The assistant sees which invoice is open and can select a field or switch the views.
  useAssistantScreen({
    id: `invoice:${id}`,
    label: `${t("Invoice")} · ${doc ? (S.edits[id]?.name ?? (doc.rec.truth ?? doc.rec.model).issuer.name ?? id) : id}`,
    snapshot: () => ({
      invoice_id: id,
      panel: tab,
      document_view: shown,
      selected_field: selAt?.id === id ? selAt.k : null,
    }),
    handle: (cmd) => {
      if (cmd.document_view === "page" || cmd.document_view === "photo" || cmd.document_view === "standard") show(cmd.document_view);
      if (cmd.panel === "checks" || cmd.panel === "fields") setTab(cmd.panel);
      const k = DOC_FIELDS.find((x) => x.k === cmd.field)?.k;
      if (k) {
        setSelAt({ id, k });
        if (cmd.panel !== "checks") setTab("fields");
      }
    },
  });
  if (!doc) return null;

  const v = viewOf(doc.rec, doc.split, S.edits[id], S.policy);
  const photoOk = pagesOk && !!boxes && hasPhoto(boxes);
  const sel = selAt?.id === id ? selAt.k : null;
  const select = (k: DocField) => setSelAt({ id, k });
  const pick = (k: DocField) => {
    select(k);
    setTab("fields");
  };
  const f = v.flat;
  const pos = order.indexOf(id);
  const prevId = pos > 0 ? order[pos - 1] : null;
  const nextId = pos < order.length - 1 ? order[pos + 1] : null;
  const go = (to: string) => router.push(routes.invoice(to));
  const dec = S.dec[id];
  const risks = rowOf(v).risks;
  const train = v.split === "train";
  const cur = f.currency ?? "";
  const [word, ink] = WORD[v.decision];
  const rec = v.decision === "pay" ? "released" : "blocked";
  const vendor = f.name ?? t("No vendor name");
  const number = f.number ?? t("no number");


  return (
    <main className="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-12 text-[14px] leading-5 text-body max-[640px]:p-4">
      <nav aria-label={t("Breadcrumb")} className="flex flex-wrap items-center gap-1.5 text-[13px] leading-5 text-muted">
        <Link className="lnk" href={routes.inbox}>
          {t("Inbox")}
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-body">
          {vendor} · {number}
        </span>
      </nav>

      <div className="mt-2 mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="m-0 text-[24px] leading-8 font-medium text-ink">
            {vendor} <span className="font-normal text-muted">· {number}</span>
          </h1>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
            <span className="font-mono text-[12px]">{file}</span>
            {v.rec.uploaded && <span>{t(UPLOAD_NOTE[v.rec.uploaded.method])}</span>}
            <span>{v.vendor ? t("Vendor {id}", { id: vendorId(v.vendor.vendor_key) }) : t("Not in the company database")}</span>
          </div>
        </div>
        <div className="flex items-center gap-2.5 text-[13px] text-muted">
          <span className={`num rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${riskPillClasses(risks.band)}`}>
            {t(`{n} ${risks.band} risk`, { n: risks.score })}
          </span>
          <span>{t("{n} of {total}", { n: pos + 1, total: order.length })}</span>
        </div>
      </div>

      <div className="grid items-start gap-6 [grid-template-columns:minmax(0,3fr)_minmax(0,2fr)] max-[960px]:[grid-template-columns:minmax(0,1fr)]">
        <section aria-label={t("Document")} className="@container flex min-w-0 flex-col gap-3">
          <div role="toolbar" aria-label={t("Document")} className="flex items-center gap-2 overflow-x-auto rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-1.5 py-1.5">
            <div role="group" aria-label={t("Invoices")} className={`${SEG} flex-none`}>
              <button
                className={`${seg(false)} flex w-7 items-center justify-center px-0 hover:bg-hover disabled:cursor-not-allowed disabled:text-[#d4d4d4] disabled:hover:bg-transparent`}
                onClick={() => prevId && go(prevId)}
                disabled={!prevId}
                aria-label={t("Previous invoice")}
                title={t("Previous invoice")}
              >
                <ChevLeft />
              </button>
              <button
                className={`${seg(false)} flex w-7 items-center justify-center px-0 hover:bg-hover disabled:cursor-not-allowed disabled:text-[#d4d4d4] disabled:hover:bg-transparent`}
                onClick={() => nextId && go(nextId)}
                disabled={!nextId}
                aria-label={t("Next invoice")}
                title={t("Next invoice")}
              >
                <ChevRight />
              </button>
            </div>
            <div role="group" aria-label={t("Show the document as")} className={`${SEG} ml-auto flex-none items-center`}>
              {([...(photoOk ? ([["photo", "Photo"]] as const) : []), ["page", photoOk ? "Straightened" : "Original"], ["standard", "Standardized"]] as const).map(([k, label], i) => (
                <Fragment key={k}>
                  {i > 0 && (
                    <span aria-hidden="true" className="flex w-2.5 justify-center text-subtle @max-[440px]:hidden">
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m9 18 6-6-6-6" />
                      </svg>
                    </span>
                  )}
                  <button onClick={() => show(k)} aria-pressed={shown === k} className={`whitespace-nowrap ${seg(shown === k)} px-2`}>
                    {t(label)}
                  </button>
                </Fragment>
              ))}
            </div>
          </div>

          <div className="relative">
            {playing && boxes ? (
              <div className="box-border h-[calc(100vh-240px)] min-h-[560px] [container-type:size] overflow-hidden rounded-lg border border-[rgba(23,23,23,0.10)] bg-hover px-5 py-6">
                <DocIntro
                  key={id}
                  v={v}
                  boxes={boxes}
                  zoom={zoom}
                  speed={introPlayed ? 2 : 0.8}
                  onStage={setStage}
                  onDone={() => {
                    introPlayed = true;
                    setLook("standard");
                    setIntroDone(id);
                  }}
                />
              </div>
            ) : look === "standard" ? (
              <div className="box-border h-[calc(100vh-240px)] min-h-[560px] [container-type:size] overflow-auto rounded-lg border border-[rgba(23,23,23,0.10)] bg-hover px-5 py-6">
                <StandardSheet key={id} v={v} boxes={pagesOk ? boxes : undefined} zoom={zoom} sel={sel} onPick={pick} />
              </div>
            ) : pagesOk && boxes ? (
              <>
                <div aria-label={t("Legend")} className="flex flex-wrap gap-x-5 gap-y-2 px-1 text-[12px] leading-4 text-muted">
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="box-border h-2.5 w-[18px] rounded-[2px] border border-[#b45309] bg-[#fde68a]" />
                    {t("Where a value was read")}
                  </span>
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="box-border h-2.5 w-[18px] rounded-[2px] border-2 border-[#b42318]" />
                    {t("A check failed on it")}
                  </span>
                  {train && (
                    <span className="flex items-center gap-2">
                      <span aria-hidden="true" className="box-border h-2.5 w-[18px] rounded-[2px] border-[1.5px] border-dashed border-[#c2410c] bg-[#fde68a]" />
                      {t("The model read it differently")}
                    </span>
                  )}
                  {(v.rec.diag?.ocrLowBoxes?.length ?? 0) > 0 && (
                    <span className="flex items-center gap-2">
                      <span aria-hidden="true" className="box-border h-2.5 w-[18px] rounded-[2px] border-[1.5px] border-dashed border-[#7c3aed] bg-[#f3e8ff]" />
                      {t("OCR was unsure here")}
                    </span>
                  )}
                  <a className="lnk ml-auto" href={`/api/docs/${id}`} target="_blank" rel="noreferrer">
                    {t("Open the PDF")}
                  </a>
                </div>
                <div className="box-border h-[calc(100vh-240px)] min-h-[560px] [container-type:size] overflow-auto rounded-lg border border-[rgba(23,23,23,0.10)] bg-hover px-5 py-6">
                  <DocPages key={id} v={v} boxes={boxes} photo={look === "photo" && photoOk} zoom={zoom} sel={sel} onPick={pick} onMissing={() => setMissingAt(id)} />
                </div>
              </>
            ) : (
              <iframe
                key={id}
                title={t("Original invoice {file}", { file })}
                src={`/api/docs/${id}#view=FitH&navpanes=0`}
                className="box-border block h-[calc(100vh-220px)] min-h-[560px] w-full rounded-lg border border-[rgba(23,23,23,0.10)] bg-hover"
              />
            )}
            {(pagesOk || look === "standard") && (
              <div role="group" aria-label={t("Zoom")} className={`${SEG} absolute right-3 bottom-3 z-10 items-center bg-white/95 shadow-[0_2px_8px_rgba(23,23,23,0.12)] backdrop-blur-sm`}>
                {(
                  [
                    [-1, "Zoom out", "M5 12h14"],
                    [1, "Zoom in", "M5 12h14M12 5v14"],
                  ] as const
                ).map(([d, label, path], i) => {
                  const to = ZOOMS[ZOOMS.indexOf(zoom) + d];
                  const btn = (
                    <button
                      key={label}
                      onClick={() => to && (playing && show("standard"), setZoom(to))}
                      disabled={!to}
                      aria-label={t(label)}
                      title={t(label)}
                      className={`${seg(false)} flex w-7 items-center justify-center px-0 hover:bg-hover disabled:cursor-not-allowed disabled:text-[#d4d4d4] disabled:hover:bg-transparent`}
                    >
                      <Svg size={14}>
                        <path d={path} />
                      </Svg>
                    </button>
                  );
                  return i === 0 ? (
                    <Fragment key={label}>
                      {btn}
                      <span aria-live="polite" className="num w-10 text-center text-[12px] font-medium text-body">
                        {zoom}%
                      </span>
                    </Fragment>
                  ) : (
                    btn
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <div className="@container sticky top-6 flex min-w-0 flex-col gap-4 max-[960px]:static">
          <DetailRiskCard risks={risks} />
          <div role="tablist" aria-label={t("Invoice details")} className="flex gap-1 rounded-[10px] bg-hover p-1">
            {(
              [
                ["fields", t("Extracted fields")],
                ["checks", t("Checks {n}/{total}", { n: v.checks.filter((c) => c.st === "pass").length, total: v.checks.length })],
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
                  {t("Checks against the company database")}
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
                  {t("Extracted fields")}
                </h2>
                <DocFields v={v} boxes={pagesOk ? boxes : undefined} sel={sel} onSelect={select} />
              </section>
            )}
          </div>

          <section aria-labelledby="ddec-h" className={CARD}>
            <h2 id="ddec-h" className={H2}>
              {dec ? t("Decision") : v.rechecked ? t("Re-checked after your correction") : train ? t("Answer") : t("Model recommendation")}
            </h2>
            {dec ? (
              <div role="status" className="mt-2">
                <div className="text-[22px] leading-8 font-medium" style={{ color: dec === "released" ? "#166534" : "#b42318" }}>
                  {dec === "released" ? t("Released") : t("Blocked")}
                </div>
                <div className="text-[13px] leading-5 text-muted">
                  {t("by you")}
                  {dec !== (v.decision === "pay" ? "released" : "blocked") ? ` · ${t("against the recommendation")}` : ""}
                </div>
                {nextId && (
                  <button className={`${MAIN} mt-4 border border-ink bg-ink text-white ${BP}`} onClick={() => go(nextId)}>
                    {t("Next invoice")}
                    <ArrowRight size={16} />
                  </button>
                )}
                <div className="mt-2 flex justify-center">
                  <button className={QUIET} onClick={() => datasetActions.decide(id, null)}>
                    {t("Reopen")}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
                  <div className="min-w-0">
                    <div className="text-[22px] leading-8 font-medium" style={{ color: ink }}>
                      {t(word)}
                    </div>
                    <div className={`text-[13px] leading-5 ${v.decision === "not_pay" ? "text-[#b42318]" : "text-muted"}`}>{say(reasonMsg(v), t)}</div>
                  </div>
                  <div className="text-right">
                    <div className="num text-[17px] leading-6 font-medium whitespace-nowrap text-ink">{f.total == null ? t("No total") : `${cur} ${fmt(Number(f.total))}`}</div>
                    <div className="num text-[13px] leading-5 whitespace-nowrap text-muted">{f.due_on ? t("due {date}", { date: dmy(f.due_on) }) : t("no due date")}</div>
                  </div>
                </div>
                {train && !v.rechecked && (
                  <p className={`m-0 mt-2 text-[13px] leading-5 ${v.modelWrong ? "font-medium text-[#b42318]" : "text-muted"}`}>
                    {v.modelWrong
                      ? t("The model said {decision}. That is wrong.", { decision: t(WORD[v.rec.modelDisp][0]) })
                      : t("The model also said {decision}.", { decision: t(WORD[v.rec.modelDisp][0]) })}
                  </p>
                )}
                {v.policyHit && !v.rechecked && v.answer === "pay" && (
                  <p className="m-0 mt-2 text-[13px] leading-5 text-muted">
                    {t(train ? "The right answer is {decision}; a custom check in Settings stops it." : "The model said {decision}; a custom check in Settings stops it.", {
                      decision: t(WORD.pay[0]),
                    })}
                  </p>
                )}
                {v.decision === "pay" ? (
                  <button className={`${MAIN} mt-4 border border-ink bg-ink text-white ${BP}`} onClick={() => datasetActions.decide(id, "released", rec)}>
                    <ArrowRight size={16} />
                    {t("Release payment")}
                  </button>
                ) : (
                  <button className={`${MAIN} mt-4 border border-[#b42318] bg-[#b42318] text-white ${BD}`} onClick={() => datasetActions.decide(id, "blocked", rec)}>
                    <Ban size={16} />
                    {t("Block & flag")}
                  </button>
                )}
                <div className="mt-2 flex justify-center">
                  <button className={QUIET} onClick={() => datasetActions.decide(id, v.decision === "pay" ? "blocked" : "released", rec)}>
                    {v.decision === "pay" ? t("Block instead") : t("Release anyway")}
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
  const t = useT();
  const tone = c.st === "fail" ? "text-[#b42318]" : "text-ink";
  return (
    <li className="flex items-start gap-2.5 border-t border-[rgba(23,23,23,0.06)] py-2">
      <span className="flex h-5 w-[18px] flex-none items-center">
        {c.st === "pass" && <Check stroke="#166534" label={t("Pass")} />}
        {c.st === "fail" && (
          <Svg size={18} stroke="#b42318" join={false} label={t("Fail")}>
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </Svg>
        )}
        {c.st === "skip" && (
          <Svg size={18} stroke="#525252" join={false} label={t("Not run")}>
            <path d="M6 12h12" />
          </Svg>
        )}
      </span>
      <span className="min-w-0">
        <span className={`block text-[13px] leading-5 font-medium ${tone}`}>
          {checkLabel(c, t)}
          {c.effect && (
            <span className="ml-1.5 font-normal text-muted">
              · {c.st === "fail" && c.effect === "review" ? t("Needs review") : t("Company check")}
            </span>
          )}
        </span>
        <span className="block text-[12px] leading-[18px] [overflow-wrap:anywhere] text-body">{say(c.detailMsg, t)}</span>
      </span>
    </li>
  );
}
