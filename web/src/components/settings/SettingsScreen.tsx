"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CURRENT_USER,
  DEFAULT_SETTINGS,
  ROLE_LABEL,
  SECTIONS,
  type Role,
  type SectionId,
  type SettingKey,
  type SettingsValues,
} from "@/data/settings";
import { changedKeys, validate } from "./model";
import motion from "./motion.module.css";
import { ApprovalsSection, RulesSection } from "./RuleSections";
import { IntegrationsSection, ModelsSection } from "./SystemSections";
import { RetentionSection, VendorSection, type TestState } from "./DataSections";
import { DataSetSection } from "./DataSetSection";
import { DemoSection } from "./DemoSection";
import { UsersSection } from "./UsersSection";
import { PILL_P, PILL_S, TR } from "./ui";
import { shortModel, useModelStatus } from "@/lib/model-status";

/** The sections that change what the app does today. Every other section is a design for later. */
const LIVE: readonly SectionId[] = ["dataset", "demo"];
const isLive = (id: SectionId) => LIVE.includes(id);
const GROUPS = [
  { title: "Works now", list: SECTIONS.filter((s) => isLive(s[0])) },
  { title: "Preview · not built yet", list: SECTIONS.filter((s) => !isLive(s[0])) },
];

type View = "normal" | "saved" | "error";

export function SettingsScreen() {
  const raw = useSearchParams().get("view");
  const view: View = raw === "saved" || raw === "error" ? raw : "normal";

  const [section, setSection] = useState<SectionId>("dataset");
  const [values, setValues] = useState<SettingsValues>(DEFAULT_SETTINGS);
  const [baseline, setBaseline] = useState<SettingsValues>(DEFAULT_SETTINGS);
  const [toast, setToast] = useState(false);
  const [saveTried, setSaveTried] = useState(false);
  const [test, setTest] = useState<TestState>("idle");
  const [dbFixed, setDbFixed] = useState(false);
  const [health, setHealth] = useState<"idle" | "busy" | "done">("idle");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("clerk");
  const [inviteErr, setInviteErr] = useState(false);
  const [inviteOk, setInviteOk] = useState("");
  const [exportMsg, setExportMsg] = useState("");

  // Pending timeouts, cleared on unmount.
  const timers = useRef<number[]>([]);
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((t) => window.clearTimeout(t));
  }, []);
  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.current = timers.current.filter((x) => x !== id);
      fn();
    }, ms);
    timers.current.push(id);
  }, []);

  const set = useCallback(<K extends SettingKey>(k: K, val: SettingsValues[K]) => {
    setValues((v) => ({ ...v, [k]: val }));
    setToast(false);
  }, []);

  const changed = changedKeys(values, baseline);
  const dirtySecs = SECTIONS.filter((s) => s[3].some((k) => changed.includes(k)));
  const cur = SECTIONS.find((s) => s[0] === section) ?? SECTIONS[0];
  const err = validate(values);
  const errCount = Object.values(err).filter(Boolean).length;
  const clean = changed.length === 0;

  const dbBroken = view === "error" && !dbFixed;

  const testConn = () => {
    if (!values.dbPath.trim()) {
      setTest("fail");
      setSaveTried(true);
      return;
    }
    setTest("testing");
    const willFail = view === "error" && values.dbPath === baseline.dbPath && !dbFixed;
    later(() => {
      if (willFail) setTest("fail");
      else {
        setTest("ok");
        setDbFixed(true);
      }
    }, 1200);
  };

  const invite = () => {
    const em = inviteEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) || values.users.some((u) => u.email === em)) {
      setInviteErr(true);
      setInviteOk("");
      return;
    }
    const name = em
      .split("@")[0]
      .split(/[._-]/)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(" ");
    set("users", values.users.concat([{ id: "u" + Date.now(), name, email: em, role: inviteRole, last: "Invite on save" }]));
    setInviteEmail("");
    setInviteOk(name + " added as " + ROLE_LABEL[inviteRole] + ". The invite is sent when you save.");
  };

  const discard = () => {
    setValues(baseline);
    setSaveTried(false);
    setTest("idle");
    setInviteOk("");
    setInviteErr(false);
  };

  const save = () => {
    const bad = (Object.keys(err) as (keyof typeof err)[]).filter((k) => err[k]);
    if (bad.length) {
      const where = SECTIONS.find((s) => (s[3] as readonly string[]).includes(bad[0]));
      setSaveTried(true);
      if (where) setSection(where[0]);
      return;
    }
    const nv = {
      ...values,
      users: values.users.map((u) => (u.last === "Invite on save" ? { ...u, last: "Invite sent" } : u)),
    };
    setValues(nv);
    setBaseline(nv);
    setSaveTried(false);
    setToast(true);
    setInviteOk("");
    later(() => setToast(false), 4000);
  };

  const showToast = view === "saved" || toast;
  const toastNote =
    view === "saved" && !toast
      ? `· 09:44 by ${CURRENT_USER.name} · logged in the audit log`
      : `· just now by ${CURRENT_USER.name} · logged in the audit log`;

  let dirtyText = "No unsaved changes";
  let dirtyColor = "text-muted";
  if (!clean) {
    dirtyText =
      changed.length +
      (changed.length === 1 ? " unsaved change" : " unsaved changes") +
      " in " +
      dirtySecs.map((s) => s[1]).join(", ");
    dirtyColor = "text-body";
  }
  if (!clean && saveTried && errCount) {
    dirtyText = "Fix " + errCount + (errCount === 1 ? " field" : " fields") + " marked in red before saving.";
    dirtyColor = "text-stop";
  }

  const sectionProps = { v: values, set, err };

  return (
    <main className="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 max-[720px]:px-4">
      <div className="mb-5">
        <h1 className="m-0 text-2xl leading-8 font-medium text-ink">Settings</h1>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <nav aria-label="Settings sections" className="max-w-[260px] min-w-0 flex-[1_1_220px] max-[720px]:max-w-none max-[720px]:basis-full">
          {GROUPS.map((g) => (
            <div key={g.title} className="mb-3">
              <div className="px-3 pt-1 pb-1.5 text-xs leading-4 text-subtle">{g.title}</div>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {g.list.map((s) => {
              const on = s[0] === cur[0];
              return (
                <li key={s[0]}>
                  <button
                    type="button"
                    onClick={() => setSection(s[0])}
                    aria-current={on ? "page" : "false"}
                    className={`${TR} box-border flex min-h-11 w-full items-center justify-between gap-2 border-0 px-3 text-left text-sm hover:bg-hover ${
                      on ? "bg-hover font-medium text-ink shadow-[inset_2px_0_0_#171717]" : "bg-transparent font-normal text-body"
                    }`}
                  >
                    <span className={isLive(s[0]) ? "" : "text-muted"}>{s[1]}</span>
                    {dirtySecs.includes(s) && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-normal text-muted">
                        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-[3px] bg-ink" />
                        Edited
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
            </div>
          ))}
        </nav>

        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
          {showToast && (
            <div
              role="status"
              className={`${motion.rise} flex items-center gap-2.5 border border-[rgba(18,128,92,0.24)] bg-pay-bg px-4 py-3 text-pay`}
            >
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <span className="font-medium">Settings saved</span>
              <span className="text-body">{toastNote}</span>
            </div>
          )}

          {dbBroken && (
            <div role="alert" className="flex flex-wrap gap-x-4 gap-y-3 border border-[rgba(192,38,45,0.24)] bg-stop-bg px-5 py-4">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#b42318" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
                <ellipse cx="12" cy="5" rx="8" ry="3" />
                <path d="M4 5v6c0 1.7 3.6 3 8 3" />
                <path d="M4 11v6c0 1.7 3.6 3 8 3" />
                <path d="m16 15 5 5" />
                <path d="m21 15-5 5" />
              </svg>
              <div className="min-w-0 flex-[1_1_360px]">
                <div className="font-medium text-ink">Can&apos;t connect to the company database</div>
                <p className="mt-0.5 mb-0">
                  Vendor, IBAN, duplicate and PO checks are paused. New invoices go to Needs review until the connection is
                  back.
                </p>
                <p className="mono mt-2 mb-0 text-xs [overflow-wrap:anywhere] text-body">
                  unable to open database file: {baseline.dbPath}
                </p>
                <p className="mt-2 mb-0 text-[13px]">
                  To fix: check that the file exists on <span className="mono">gpu-01.internal</span> and that the{" "}
                  <span className="mono">ap-service</span> user can read it, for example with{" "}
                  <span className="mono">ls -l {baseline.dbPath}</span>. If the file moved, update the path under Vendor data
                  source and test again.
                </p>
              </div>
              <div className="flex flex-none flex-wrap items-start gap-2">
                <button type="button" onClick={() => setSection("vendor")} className={`${PILL_S} px-3.5`}>
                  Open vendor data source
                </button>
                <button type="button" onClick={testConn} className={`${PILL_P} px-3.5`}>
                  Test again
                </button>
              </div>
            </div>
          )}

          <section aria-labelledby="sec-title" className="rounded-lg border border-[rgba(23,23,23,0.10)] bg-white">
            <div className="border-b border-[rgba(23,23,23,0.10)] px-6 py-5 max-[720px]:p-4">
              <h2 id="sec-title" className="m-0 text-lg leading-[26px] font-medium text-ink">
                {cur[1]}
              </h2>
              <p className="mt-0.5 mb-0 text-muted">{cur[2]}</p>
            </div>

            {!isLive(cur[0]) && <PreviewNote section={cur[0]} />}

            {/* A preview section is shown, greyed out, but cannot be changed. */}
            <div inert={!isLive(cur[0])} className={isLive(cur[0]) ? "" : "opacity-55 select-none"}>

            {cur[0] === "dataset" && <DataSetSection />}
            {cur[0] === "demo" && <DemoSection />}
            {cur[0] === "models" && (
              <ModelsSection
                health={health}
                runHealth={() => {
                  setHealth("busy");
                  later(() => setHealth("done"), 1000);
                }}
              />
            )}
            {cur[0] === "rules" && <RulesSection {...sectionProps} />}
            {cur[0] === "approvals" && <ApprovalsSection {...sectionProps} />}
            {cur[0] === "vendor" && (
              <VendorSection
                {...sectionProps}
                test={test}
                dbBroken={dbBroken}
                testConn={testConn}
                setDbPath={(p) => {
                  set("dbPath", p);
                  setTest("idle");
                }}
              />
            )}
            {cur[0] === "retention" && <RetentionSection {...sectionProps} />}
            {cur[0] === "users" && (
              <UsersSection
                {...sectionProps}
                inviteEmail={inviteEmail}
                inviteRole={inviteRole}
                inviteErr={inviteErr}
                inviteOk={inviteOk}
                setInviteEmail={(e) => {
                  setInviteEmail(e);
                  setInviteErr(false);
                  setInviteOk("");
                }}
                setInviteRole={setInviteRole}
                invite={invite}
              />
            )}
            {cur[0] === "integrations" && (
              <IntegrationsSection
                {...sectionProps}
                exportMsg={exportMsg}
                testExport={() =>
                  setExportMsg(
                    "Wrote " +
                      (values.exportPath || "/srv/ap/export").replace(/\/$/, "") +
                      "/" +
                      (values.exportFmt === "csv" ? "payments_test_2026-12-04.csv" : "pain001_test_2026-12-04.xml") +
                      " (0 payments, test only)",
                  )
                }
              />
            )}

            {cur[0] !== "dataset" && cur[0] !== "demo" && (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-[rgba(23,23,23,0.10)] bg-page px-6 py-4 max-[720px]:p-4">
                <span role="status" className={`text-sm ${dirtyColor}`}>
                  {dirtyText}
                </span>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={discard}
                    disabled={clean}
                    className={`${TR} min-h-11 rounded-lg border bg-white px-[22px] text-[15px] font-medium enabled:hover:border-muted enabled:hover:bg-hover disabled:cursor-not-allowed ${
                      clean ? "border-[rgba(23,23,23,0.10)] text-subtle" : "border-line-strong text-body"
                    }`}
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    onClick={save}
                    disabled={clean}
                    className={`${TR} min-h-11 rounded-lg border-0 px-[22px] text-[15px] font-medium enabled:hover:bg-[#2a2a2a] enabled:active:bg-black disabled:cursor-not-allowed ${
                      clean ? "bg-hover text-muted" : "bg-ink text-white"
                    }`}
                  >
                    Save changes
                  </button>
                </div>
              </div>
            )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

/** What a preview section is, said plainly, and what the app really does today. */
function PreviewNote({ section }: { section: SectionId }) {
  const m = useModelStatus();
  const today: Partial<Record<SectionId, string>> = {
    models:
      m == null
        ? "Checking which model the assistant uses…"
        : m.live
          ? `Today the assistant runs on ${shortModel(m.model)}. The extractions and decisions shown come from the pipeline's saved run.`
          : "Today no model is connected: the assistant gives scripted demo replies, and the extractions and decisions shown come from the pipeline's saved run.",
    rules:
      "Today every invoice gets the same eight checks (vendor, blacklist, IBAN, payment reference, duplicate, number and total, dates, total against subtotal and printed VAT), always on. There is no confidence threshold and no Needs review state yet.",
    approvals: "Today anyone can release or block an invoice in one click, and no reason is asked.",
    vendor: "Today the checks read the company database built into the app: 140 vendors, 20 blacklisted, 632 past payments.",
    retention: "Today nothing is kept: decisions and corrections live in this browser tab until it reloads.",
    users: "Today there is one demo user and no sign-in.",
    integrations: "Today there is no invoice intake and no payment export.",
  };
  return (
    <div role="note" className="flex items-start gap-2.5 border-b border-[rgba(23,23,23,0.10)] bg-review-bg px-6 py-3.5 text-[14px] leading-[22px] text-body max-[720px]:p-4">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9a3412" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v6M12 16.5v.5" />
      </svg>
      <div>
        <span className="font-medium text-ink">Preview, not built yet.</span> This is how the section is meant to work; changing it does nothing. {today[section]}
      </div>
    </div>
  );
}
