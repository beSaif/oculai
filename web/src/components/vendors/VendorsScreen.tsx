"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { routes } from "@/lib/routes";
import { enrich, isKnown, selKey, type Filter, type Req, type Tab } from "./model";
import { BTN_DARK, BTN_GHOST, FADE_KEYFRAMES } from "./ui";
import { VendorList } from "./VendorList";
import { VendorRecordPanel } from "./VendorRecordPanel";
import { UnknownVendorPanel } from "./UnknownVendorPanel";

export interface VState {
  sel: string;
  q: string;
  filter: Filter;
  tab: Tab;
  req: Req;
  mode: "verify" | "reject" | null;
  outcome: "" | "confirmed" | "denied";
  who: string;
  rejectReason: string;
  err: string;
  triedSubmit: boolean;
  onboarding: boolean;
  retried: boolean;
  synced: boolean;
  cleared: boolean;
}

export type SetV = (p: Partial<VState>) => void;

const INITIAL: VState = {
  sel: "V-0377",
  q: "",
  filter: "all",
  tab: "overview",
  req: "pending",
  mode: null,
  outcome: "",
  who: "",
  rejectReason: "",
  err: "",
  triedSubmit: false,
  onboarding: false,
  retried: false,
  synced: false,
  cleared: false,
};

type View = "normal" | "empty" | "loading" | "error";

export function VendorsScreen() {
  const params = useSearchParams();
  const raw = params.get("view");
  const propView: View = raw === "empty" || raw === "loading" || raw === "error" ? raw : "normal";
  const [S, setS] = useState<VState>(INITIAL);
  const set: SetV = (p) => setS((s) => ({ ...s, ...p }));

  const view: View = S.retried && propView === "error" ? "normal" : propView;
  const reqOpen = S.req === "pending";
  const all = enrich(reqOpen);

  const forcedEmpty = view === "empty" && !S.cleared;
  const qVal = forcedEmpty ? S.q || "Bauhaus Logistik" : S.q;
  const q = qVal.trim().toLowerCase();
  const shown = all.filter((e) => {
    const m = e.m;
    const matchQ =
      !q || [m.name, m.vid || "", m.city, isKnown(m) ? m.uid : "", m.cc].join(" ").toLowerCase().includes(q);
    const unknown = !isKnown(m);
    const matchF =
      S.filter === "all" ||
      (S.filter === "risk" && e.risk && !unknown) ||
      (S.filter === "bank" && m.vid === "V-0377" && reqOpen) ||
      (S.filter === "unknown" && unknown);
    return matchQ && matchF;
  });

  const listEmpty = shown.length === 0;
  const selEntry = all.find((e) => selKey(e) === S.sel);
  const visibleSel = !!selEntry && shown.includes(selEntry);
  const showUnknown = !listEmpty && visibleSel && !isKnown(selEntry.m);
  const showRecord = !listEmpty && visibleSel && isKnown(selEntry.m);
  const recEntry = showRecord && selEntry ? selEntry : all[1];

  return (
    <main className="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-12 max-[640px]:px-4">
      <style>{FADE_KEYFRAMES}</style>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="m-0 text-[24px] leading-[1.25] font-medium text-ink">Vendors</h1>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span role="status" className="inline-flex items-center gap-1.5 text-[13px] text-muted">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <ellipse cx="12" cy="5" rx="8" ry="3" />
              <path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5" />
              <path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
            </svg>
            {S.synced
              ? "Synced from company DB 4 Dec 10:42 · read-only mirror"
              : "Synced from company DB 4 Dec 08:00 · read-only mirror"}
          </span>
          <button
            type="button"
            onClick={() => set({ synced: true })}
            className={`inline-flex min-h-9 items-center gap-1.5 px-3.5 text-[13px] ${BTN_GHOST}`}
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
              <path d="M4 3v5h5" />
              <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
              <path d="M20 21v-5h-5" />
            </svg>
            Sync now
          </button>
        </div>
      </div>

      {view === "error" && (
        <section
          role="alert"
          className="flex flex-col items-center gap-3 rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white px-8 py-12 text-center"
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#b42318" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <ellipse cx="12" cy="5" rx="8" ry="3" />
            <path d="M4 5v6c0 1.7 3.6 3 8 3" />
            <path d="M4 11v6c0 1.7 3.6 3 8 3" />
            <path d="M16 15l5 5M21 15l-5 5" />
          </svg>
          <h2 className="m-0 text-[18px] font-medium text-ink">Can&apos;t reach the company DB mirror</h2>
          <p className="m-0 max-w-[520px] text-muted">
            The last sync at 08:00 is still on file, but we couldn&apos;t load it just now (timeout after 10 s on
            db-mirror.internal). Invoice checks keep using the 08:00 copy, so nothing is paid against unverified data.
          </p>
          <div className="mt-1 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => set({ retried: true })} className={`min-h-11 px-[22px] text-[14px] ${BTN_DARK}`}>
              Try again
            </button>
            <Link
              href={routes.settings}
              className={`box-border inline-flex min-h-11 items-center px-[22px] text-[14px] no-underline ${BTN_GHOST}`}
            >
              Check connection settings
            </Link>
          </div>
        </section>
      )}

      {view === "loading" && <LoadingView />}

      {(view === "normal" || view === "empty") && (
        <div className="flex flex-wrap items-start gap-6">
          <VendorList
            S={S}
            set={set}
            all={all}
            shown={shown}
            qVal={qVal}
            q={q}
            reqOpen={reqOpen}
            listEmpty={listEmpty}
          />
          <section aria-label="Vendor record" className="min-w-0 flex-[999_1_560px]">
            {!showRecord && !showUnknown && (
              <div className="rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white px-8 py-16 text-center text-muted">
                <p className="m-0 text-[16px] font-medium text-ink">No vendor selected</p>
                <p className="mt-1 mb-0 text-[14px]">
                  Pick a vendor from the list to see its record, bank details, POs and invoices.
                </p>
              </div>
            )}
            {showUnknown && <UnknownVendorPanel onboarding={S.onboarding} set={set} />}
            {showRecord && <VendorRecordPanel key={selKey(recEntry)} S={S} set={set} e={recEntry} reqOpen={reqOpen} />}
          </section>
        </div>
      )}
    </main>
  );
}

const SK_ROWS = [0, 1, 2, 3, 4, 5, 6, 7];

function LoadingView() {
  return (
    <div aria-busy="true" aria-label="Loading vendors" className="flex flex-wrap items-start gap-6">
      <section className="max-w-[460px] min-w-0 flex-[1_1_360px] rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white">
        <div className="border-b border-[rgba(23,23,23,0.10)] p-4">
          <div className="sk h-10 rounded-[8px]" />
        </div>
        {SK_ROWS.map((i) => (
          <div key={i} className="flex flex-col gap-2 border-b border-[rgba(23,23,23,0.06)] px-4 py-3.5">
            <div className="sk h-[14px]" style={{ width: `${55 + ((i * 13) % 35)}%` }} />
            <div className="sk h-3" style={{ width: `${35 + ((i * 7) % 25)}%` }} />
          </div>
        ))}
      </section>
      <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-4 rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-white p-6">
        <div className="sk h-7 w-[40%]" />
        <div className="sk h-[14px] w-[25%]" />
        <div className="sk mt-2 h-9 w-[60%]" />
        <div className="grid grid-cols-2 gap-4">
          <div className="sk h-[120px]" />
          <div className="sk h-[120px]" />
        </div>
        <div className="sk h-[180px]" />
        <p className="m-0 text-[13px] text-muted">Loading the vendor master from the company DB…</p>
      </section>
    </div>
  );
}
