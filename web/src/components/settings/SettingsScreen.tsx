"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CURRENT_USER,
  SECTIONS,
  type Role,
  type SectionId,
  type SettingKey,
  type SettingsValues,
} from "@/data/settings";
import { changedKeys, validate } from "./model";
import motion from "./motion.module.css";
import { ApprovalsSection, RulesSection } from "./RuleSections";
import { CustomChecksSection } from "./CustomChecksSection";
import { IntegrationsSection, ModelsSection } from "./SystemSections";
import {
  RetentionSection,
  VendorSection,
  type TestState,
} from "./DataSections";
import { DataSetSection } from "./DataSetSection";
import { DemoSection } from "./DemoSection";
import { LanguageSection } from "./LanguageSection";
import { PaymentSection } from "./PaymentSection";
import { UsersSection } from "./UsersSection";
import { PILL_P, PILL_S, TR, rich } from "./ui";
import { useT } from "@/lib/i18n";
import { datasetActions, useSettings } from "@/lib/dataset-store";
import { ruleChanges, settingsActions } from "@/lib/settings-store";

/** Sections that apply at once, with no Save: they change only this browser. */
const INSTANT: readonly SectionId[] = ["dataset", "demo", "language"];
const isInstant = (id: SectionId) => INSTANT.includes(id);

/** The nav, in groups. Demo mode is left out: it gets its own shortcut. */
const NAV: ReadonlyArray<{ title: string; ids: readonly SectionId[] }> = [
  { title: "Payments", ids: ["policies", "payment", "rules", "approvals"] },
  { title: "Data", ids: ["dataset", "vendor"] },
  { title: "Workspace", ids: ["language", "users", "integrations"] },
];
const GROUPS = NAV.map((g) => ({
  title: g.title,
  list: g.ids.map((id) => SECTIONS.find((s) => s[0] === id)!),
}));

type View = "normal" | "saved" | "error";

export function SettingsScreen() {
  const raw = useSearchParams().get("view");
  const view: View = raw === "saved" || raw === "error" ? raw : "normal";

  const [section, setSection] = useState<SectionId>("policies");
  // The saved settings are the baseline: Save writes them, Discard goes back to them.
  const baseline = useSettings();
  const [values, setValues] = useState<SettingsValues>(baseline);
  const [seen, setSeen] = useState(baseline);
  if (seen !== baseline) {
    // Saved settings arrived (read after hydration, or saved): follow them unless something is being edited.
    setSeen(baseline);
    if (changedKeys(values, seen).length === 0) setValues(baseline);
  }
  const [toast, setToast] = useState(false);
  const [saveTried, setSaveTried] = useState(false);
  const [test, setTest] = useState<TestState>("idle");
  const [dbFixed, setDbFixed] = useState(false);
  const [health, setHealth] = useState<"idle" | "busy" | "done">("idle");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("clerk");
  const [inviteErr, setInviteErr] = useState(false);
  const [inviteOk, setInviteOk] = useState<{ name: string; role: Role } | null>(
    null,
  );
  const [exportFile, setExportFile] = useState("");
  const t = useT();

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

  const set = useCallback(
    <K extends SettingKey>(k: K, val: SettingsValues[K]) => {
      setValues((v) => ({ ...v, [k]: val }));
      setToast(false);
    },
    [],
  );

  const changed = changedKeys(values, baseline);
  const dirtySecs = SECTIONS.filter((s) =>
    s[3].some((k) => changed.includes(k)),
  );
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
    const willFail =
      view === "error" && values.dbPath === baseline.dbPath && !dbFixed;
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
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) ||
      values.users.some((u) => u.email === em)
    ) {
      setInviteErr(true);
      setInviteOk(null);
      return;
    }
    const name = em
      .split("@")[0]
      .split(/[._-]/)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(" ");
    set(
      "users",
      values.users.concat([
        {
          id: "u" + Date.now(),
          name,
          email: em,
          role: inviteRole,
          last: "Invite on save",
        },
      ]),
    );
    setInviteEmail("");
    setInviteOk({ name, role: inviteRole });
  };

  const discard = () => {
    setValues(baseline);
    setSaveTried(false);
    setTest("idle");
    setInviteOk(null);
    setInviteErr(false);
  };

  const save = () => {
    const bad = (Object.keys(err) as (keyof typeof err)[]).filter(
      (k) => err[k],
    );
    if (bad.length) {
      const where = SECTIONS.find((s) =>
        (s[3] as readonly string[]).includes(bad[0]),
      );
      setSaveTried(true);
      if (where) setSection(where[0]);
      return;
    }
    const nv = {
      ...values,
      users: values.users.map((u) =>
        u.last === "Invite on save" ? { ...u, last: "Invite sent" } : u,
      ),
    };
    setValues(nv);
    settingsActions.save(nv);
    datasetActions.logSettings(
      dirtySecs.map((s) => s[1]),
      ruleChanges(baseline.customRules, nv.customRules),
    );
    setSaveTried(false);
    setToast(true);
    setInviteOk(null);
    later(() => setToast(false), 4000);
  };

  const showToast = view === "saved" || toast;
  const toastNote =
    view === "saved" && !toast
      ? t("· {time} by {name} · logged in the audit log", {
          time: "09:44",
          name: CURRENT_USER.name,
        })
      : t("· just now by {name} · logged in the audit log", {
          name: CURRENT_USER.name,
        });

  let dirtyText = t("No unsaved changes");
  let dirtyColor = "text-muted";
  if (!clean) {
    const where = dirtySecs.map((s) => t(s[1])).join(", ");
    dirtyText =
      changed.length === 1
        ? t("1 unsaved change in {sections}", { sections: where })
        : t("{n} unsaved changes in {sections}", {
            n: changed.length,
            sections: where,
          });
    dirtyColor = "text-body";
  }
  if (!clean && saveTried && errCount) {
    dirtyText =
      errCount === 1
        ? t("Fix 1 field marked in red before saving.")
        : t("Fix {n} fields marked in red before saving.", { n: errCount });
    dirtyColor = "text-stop";
  }

  const sectionProps = { v: values, set, err };

  return (
    <main className="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 max-[720px]:px-4">
      <div className="mb-5">
        <h1 className="m-0 text-2xl leading-8 font-medium text-ink">
          {t("Settings")}
        </h1>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <nav
          aria-label={t("Settings sections")}
          className="max-w-[260px] min-w-0 flex-[1_1_220px] max-[720px]:max-w-none max-[720px]:basis-full"
        >
          {GROUPS.map((g) => (
            <div key={g.title} className="mb-3">
              <div className="px-3 pt-1 pb-1.5 text-xs leading-4 text-subtle">
                {t(g.title)}
              </div>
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
                          on
                            ? "bg-hover font-medium text-ink shadow-[inset_2px_0_0_#171717]"
                            : "bg-transparent font-normal text-body"
                        }`}
                      >
                        <span>{t(s[1])}</span>
                        {dirtySecs.includes(s) && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-normal text-muted">
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 rounded-[3px] bg-ink"
                            />
                            {t("Edited")}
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
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <span className="font-medium">{t("Settings saved")}</span>
              <span className="text-body">{toastNote}</span>
            </div>
          )}

          {dbBroken && (
            <div
              role="alert"
              className="flex flex-wrap gap-x-4 gap-y-3 border border-[rgba(192,38,45,0.24)] bg-stop-bg px-5 py-4"
            >
              <svg
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#b42318"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mt-0.5 flex-none"
              >
                <ellipse cx="12" cy="5" rx="8" ry="3" />
                <path d="M4 5v6c0 1.7 3.6 3 8 3" />
                <path d="M4 11v6c0 1.7 3.6 3 8 3" />
                <path d="m16 15 5 5" />
                <path d="m21 15-5 5" />
              </svg>
              <div className="min-w-0 flex-[1_1_360px]">
                <div className="font-medium text-ink">
                  {t("Can’t connect to the company database")}
                </div>
                <p className="mt-0.5 mb-0">
                  {t(
                    "Vendor, IBAN, duplicate and PO checks are paused. New invoices go to Needs review until the connection is back.",
                  )}
                </p>
                {/* The raw error from SQLite, left in English. */}
                <p className="mono mt-2 mb-0 text-xs [overflow-wrap:anywhere] text-body">
                  unable to open database file: {baseline.dbPath}
                </p>
                <p className="mt-2 mb-0 text-[13px]">
                  {rich(
                    t(
                      "To fix: check that the file exists on {host} and that the {user} user can read it, for example with {cmd}. If the file moved, update the path under Vendor data source and test again.",
                    ),
                    {
                      host: <span className="mono">gpu-01.internal</span>,
                      user: <span className="mono">ap-service</span>,
                      cmd: (
                        <span className="mono">ls -l {baseline.dbPath}</span>
                      ),
                    },
                  )}
                </p>
              </div>
              <div className="flex flex-none flex-wrap items-start gap-2">
                <button
                  type="button"
                  onClick={() => setSection("vendor")}
                  className={`${PILL_S} px-3.5`}
                >
                  {t("Open vendor data source")}
                </button>
                <button
                  type="button"
                  onClick={testConn}
                  className={`${PILL_P} px-3.5`}
                >
                  {t("Test again")}
                </button>
              </div>
            </div>
          )}

          <section
            aria-labelledby="sec-title"
            className="rounded-lg border border-[rgba(23,23,23,0.10)] bg-white"
          >
            <div className="border-b border-[rgba(23,23,23,0.10)] px-6 py-5 max-[720px]:p-4">
              <h2
                id="sec-title"
                className="m-0 text-lg leading-[26px] font-medium text-ink"
              >
                {t(cur[1])}
              </h2>
              <p className="mt-0.5 mb-0 text-muted">{t(cur[2])}</p>
            </div>

            {cur[0] === "dataset" && <DataSetSection />}
            {cur[0] === "demo" && <DemoSection />}
            {cur[0] === "language" && <LanguageSection />}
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
            {cur[0] === "policies" && <CustomChecksSection {...sectionProps} />}
            {cur[0] === "payment" && <PaymentSection {...sectionProps} />}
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
                  setInviteOk(null);
                }}
                setInviteRole={setInviteRole}
                invite={invite}
              />
            )}
            {cur[0] === "integrations" && (
              <IntegrationsSection
                {...sectionProps}
                exportFile={exportFile}
                testExport={() =>
                  setExportFile(
                    (values.exportPath || "/srv/ap/export").replace(/\/$/, "") +
                      "/" +
                      (values.exportFmt === "csv"
                        ? "payments_test_2026-12-04.csv"
                        : "pain001_test_2026-12-04.xml"),
                  )
                }
              />
            )}

            {/* Save and Discard only where there is something to save. */}
            {!isInstant(cur[0]) && cur[3].length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-[rgba(23,23,23,0.10)] bg-page px-6 py-4 max-[720px]:p-4">
                <span role="status" className={`text-sm ${dirtyColor}`}>
                  {dirtyText}
                </span>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={discard}
                    className={`${TR} min-h-11 rounded-lg border border-line-strong bg-white px-[22px] text-[15px] font-medium text-body hover:border-muted hover:bg-hover`}
                  >
                    {t("Discard")}
                  </button>
                  <button
                    type="button"
                    onClick={save}
                    className={`${TR} min-h-11 rounded-lg border-0 bg-ink px-[22px] text-[15px] font-medium text-white hover:bg-[#2a2a2a] active:bg-black`}
                  >
                    {t("Save changes")}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
