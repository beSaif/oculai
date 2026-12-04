"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  AP_LEAD,
  APPROVAL_ITEMS,
  OUTCOMES,
  sheetFor,
  type ApprovalAct,
  type SheetKind,
} from "@/data/approve";
import { fmt } from "@/lib/format";
import { ApprovalDetail } from "./ApprovalDetail";
import { DecisionSheet } from "./DecisionSheet";
import motion from "./motion.module.css";
import {
  BackButton,
  BTN_BLUE,
  BTN_GHOST,
  HDR,
  IconBlocked,
  IconCircleCheck,
  IconTick,
  IconWarn,
  Logo,
  PILL,
} from "./parts";

type View = "normal" | "empty" | "loading" | "error";
const VIEWS: View[] = ["normal", "empty", "loading", "error"];
type Screen = "list" | "detail" | "done";
type Decision = { act: ApprovalAct; note: string };

/** The AP lead's phone approval flow (Mobile.dc.html). */
export function ApproveScreen() {
  const params = useSearchParams();
  const raw = params.get("view") as View | null;
  const propView: View = raw && VIEWS.includes(raw) ? raw : "normal";

  const [screen, setScreen] = useState<Screen>("list");
  const [idx, setIdx] = useState(0);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [text, setText] = useState("");
  const [tried, setTried] = useState(false);
  const [retried, setRetried] = useState(false);

  const view: View = retried && propView === "error" ? "normal" : propView;
  const ITEMS = APPROVAL_ITEMS;
  const waiting = ITEMS.filter((x) => !decisions[x.id]);
  const sumChf = waiting.reduce((a, x) => a + x.chf, 0);
  const allDone = waiting.length === 0;
  const isEmptyView = view === "empty";

  const x = ITEMS[idx];
  const dx = decisions[x.id];
  const o = dx ? OUTCOMES[dx.act] : OUTCOMES.block;
  const nextOpen = ITEMS.findIndex((y, j) => j !== idx && !decisions[y.id]);

  const decide = (act: ApprovalAct, note = "") => {
    setDecisions((d) => ({ ...d, [x.id]: { act, note } }));
    setScreen("done");
    setSheet(null);
    setText("");
    setTried(false);
  };
  const openSheet = (k: SheetKind) => {
    setSheet(k);
    setText("");
    setTried(false);
  };
  const resetAll = () => {
    setDecisions({});
    setScreen("list");
  };

  const sh = sheetFor(sheet ?? "ask", x, fmt(x.total));
  const onList = screen === "list" || view !== "normal";
  const onDetail = view === "normal" && screen === "detail";
  const onDone = view === "normal" && screen === "done";

  const listSummary =
    isEmptyView || view !== "normal"
      ? isEmptyView
        ? "All clear"
        : "Loading…"
      : allDone
        ? `All done · ${ITEMS.length} decided today`
        : `${waiting.length} waiting · CHF ${fmt(sumChf)} at stake (EUR at 0.94)`;

  return (
    <div className="flex min-h-dvh justify-center bg-page">
      <div
        className={`${motion.root} relative flex h-dvh max-h-[844px] w-full max-w-[390px] flex-col overflow-hidden bg-page text-[15px] leading-normal text-body`}
      >
        {onList && (
          <>
            <header className={`${HDR} px-4 pt-3 pb-5`}>
              <div className="flex h-11 items-center justify-between">
                <div className="flex items-center gap-2">
                  <Logo />
                  <span className="text-sm font-medium">To Pay, or Not to Pay</span>
                </div>
                <span
                  role="img"
                  aria-label="Signed in as Lea M., AP lead"
                  className="box-border inline-flex size-9 items-center justify-center rounded-lg border border-line bg-hover text-[13px] font-medium text-ink"
                >
                  LM
                </span>
              </div>
              <h1 className="m-0 mt-3 text-2xl leading-[1.25] font-medium">Waiting for your approval</h1>
              <p className="num m-0 mt-1 text-sm text-muted" role="status">
                {listSummary}
              </p>
            </header>

            <div className={`${motion.fade} min-h-0 flex-auto overflow-y-auto px-4 pt-4 pb-6`}>
              {view === "loading" && (
                <div aria-busy="true" aria-label="Loading approvals" className="flex flex-col gap-3">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="flex flex-col gap-2.5 rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface p-4"
                    >
                      <div className="flex justify-between gap-4">
                        <div className={`${motion.sk} h-4 w-[55%]`} />
                        <div className={`${motion.sk} h-4 w-1/4`} />
                      </div>
                      <div className={`${motion.sk} h-[22px] w-2/5 rounded-lg`} />
                      <div className={`${motion.sk} h-3 w-[70%]`} />
                    </div>
                  ))}
                </div>
              )}

              {view === "error" && (
                <div
                  role="alert"
                  className="flex flex-col items-center gap-2.5 rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface px-5 py-8 text-center"
                >
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#b42318" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M2 8.5a15 15 0 0 1 20 0" />
                    <path d="M5.5 12a10 10 0 0 1 13 0" />
                    <path d="M9 15.5a5 5 0 0 1 6 0" />
                    <path d="M3 3l18 18" />
                  </svg>
                  <h2 className="m-0 text-lg font-medium text-ink">Can&apos;t load your approvals</h2>
                  <p className="m-0 text-sm text-muted">
                    The phone can&apos;t reach the AP server on the company VPN. Nothing was approved or released. Check the VPN
                    and try again.
                  </p>
                  <button onClick={() => setRetried(true)} className={`${BTN_BLUE} mt-1.5 px-7`}>
                    Try again
                  </button>
                </div>
              )}

              {isEmptyView && (
                <div role="status" className="flex flex-col items-center gap-2 px-5 py-12 text-center">
                  <IconCircleCheck size={20} stroke="#166534" strokeWidth={1.5} />
                  <h2 className="m-0 text-lg font-medium text-ink">Nothing waiting for you</h2>
                  <p className="m-0 text-sm text-muted">
                    Blocked items and override requests from the AP team land here. You get a push notification when one
                    arrives.
                  </p>
                </div>
              )}

              {view === "normal" && (
                <>
                  <ul className="m-0 flex list-none flex-col gap-3 p-0">
                    {ITEMS.map((it, i) => {
                      const d = decisions[it.id];
                      const oc = d ? OUTCOMES[d.act] : null;
                      const doneTone = !d
                        ? ""
                        : d.act === "ask"
                          ? "bg-hover text-black"
                          : d.act === "release"
                            ? "bg-pay-bg text-pay"
                            : "bg-hover text-body";
                      return (
                        <li key={it.id}>
                          <button
                            onClick={() => {
                              setScreen("detail");
                              setIdx(i);
                              setSheet(null);
                            }}
                            aria-label={`${it.vendor}, ${it.cur} ${fmt(it.total)}, ${it.tag}${oc ? `, ${oc.list}` : ", waiting for you"}`}
                            className={`flex min-h-11 w-full flex-col gap-2 border border-[rgba(23,23,23,0.10)] p-4 text-left text-body active:bg-hover ${
                              d && d.act !== "ask" ? "bg-page opacity-80" : "bg-surface"
                            }`}
                          >
                            <span className="flex items-baseline justify-between gap-3">
                              <span className="text-base leading-[1.35] font-medium text-ink">{it.vendor}</span>
                              <span className="num text-base font-medium whitespace-nowrap text-ink">
                                <span className="text-[13px] font-normal text-muted">{it.cur}</span> {fmt(it.total)}
                              </span>
                            </span>
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className={`${PILL} ${it.tagRed ? "bg-stop-bg text-stop" : "bg-review-bg text-review"}`}>
                                {it.tagRed ? <IconBlocked /> : <IconWarn />}
                                {it.tag}
                              </span>
                              {oc && (
                                <span className={`${PILL} ${doneTone}`}>
                                  <IconTick />
                                  {oc.list}
                                </span>
                              )}
                            </span>
                            <span className="text-[13px] text-muted">
                              Invoice {it.number} · from Saif K. at {it.sent} · {it.dueNote}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {allDone && (
                    <div
                      role="status"
                      className="mt-4 flex flex-wrap items-center justify-between gap-2 bg-pay-bg p-4"
                    >
                      <span className="inline-flex items-center gap-2 font-medium text-pay">
                        <IconCircleCheck size={16} strokeWidth={2} />
                        You&apos;re through the list
                      </span>
                      <button onClick={resetAll} className={`${BTN_GHOST} min-h-11 px-4 text-sm`}>
                        Start the demo again
                      </button>
                    </div>
                  )}
                  <p className="mx-1 mt-4 mb-0 text-[13px] text-muted">
                    Only items that need an AP lead show here. Everything else is handled in the desktop inbox.
                  </p>
                </>
              )}
            </div>
          </>
        )}

        {onDetail && (
          <ApprovalDetail
            x={x}
            pos={`${idx + 1} of ${ITEMS.length}`}
            askedNote={dx && dx.act === "ask" ? dx.note : null}
            canAct={!dx || dx.act === "ask"}
            onBack={() => {
              setScreen("list");
              setSheet(null);
            }}
            onPrimary={() => decide(x.kind === "override" ? "release" : "block")}
            onSecond={() => openSheet(x.kind === "override" ? "keep" : "release")}
            onAsk={() => openSheet("ask")}
          />
        )}

        {onDone && (
          <>
            <header className={`${HDR} px-2 pt-1 pb-3`}>
              <div className="flex h-12 items-center">
                <BackButton
                  onClick={() => {
                    setScreen("list");
                    setSheet(null);
                  }}
                />
              </div>
            </header>
            <div className={`${motion.fade} min-h-0 flex-auto overflow-y-auto px-4 py-6`}>
              <div className="relative rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface px-5 pt-6 pb-7 shadow-[0_1px_2px_rgba(23,23,23,0.06),0_8px_24px_rgba(23,23,23,0.06)]">
                <p className="m-0 text-[13px] text-muted">
                  Invoice {x.number} · due {x.due}
                </p>
                <p className="m-0 mt-0.5 text-lg font-medium text-ink">{x.vendor}</p>
                <p className="num m-0 mt-0.5 text-[22px] font-medium text-ink">
                  <span className="text-sm font-normal text-muted">{x.cur}</span> {fmt(x.total)}
                </p>
                <div className="flex justify-center pt-7 pb-3">
                  <div
                    key={`${x.id}-${dx?.act}`}
                    className={`${motion.stamp} inline-block rounded-lg border-[3px] px-[18px] py-2.5 text-center mix-blend-multiply`}
                    role="status"
                    aria-label={`${o.stamp} at 10:42 by ${AP_LEAD}`}
                    style={{ borderColor: o.ink, color: o.ink, transform: "rotate(-6deg)", opacity: 0.92 }}
                  >
                    <span className="block text-[26px] leading-[1.1] font-semibold">{o.stamp}</span>
                    <span className="num mt-1 block text-[13px] font-medium">
                      {dx && dx.act === "release" ? "14:00 run · " : ""}10:42 · {AP_LEAD}
                    </span>
                  </div>
                </div>
              </div>
              <h2 className="m-0 mt-6 mb-1.5 text-base font-medium text-ink">What happens next</h2>
              <p className="m-0 text-body">{o.done}</p>
              {dx && dx.note && (
                <p className="m-0 mt-3 bg-hover px-4 py-3 text-sm text-body">
                  <span className="font-medium text-ink">Your note: </span>
                  {dx.note}
                </p>
              )}
              <button
                onClick={() => {
                  setDecisions((d) => {
                    const n = { ...d };
                    delete n[x.id];
                    return n;
                  });
                  setScreen("detail");
                }}
                className="mt-3 min-h-11 border-0 bg-transparent p-0 text-sm font-medium text-body underline"
              >
                Undo this decision
              </button>
            </div>
            <div className="flex flex-none flex-col gap-2 border-t border-[rgba(23,23,23,0.10)] bg-surface px-4 pt-3 pb-5">
              <button
                onClick={() => {
                  if (nextOpen >= 0) {
                    setScreen("detail");
                    setIdx(nextOpen);
                  } else setScreen("list");
                }}
                className={BTN_BLUE}
              >
                {nextOpen >= 0 ? "Next item" : "Back to the list"}
              </button>
            </div>
          </>
        )}

        {view === "normal" && !!sheet && screen === "detail" && (
          <DecisionSheet
            sheet={sh}
            text={text}
            tried={tried}
            onText={setText}
            onClose={() => {
              setSheet(null);
              setTried(false);
            }}
            onSubmit={() => {
              if (text.trim().length < 10) setTried(true);
              else decide(sh.act, text.trim());
            }}
          />
        )}
      </div>
    </div>
  );
}
