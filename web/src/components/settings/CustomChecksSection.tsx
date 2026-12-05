import { useMemo, useRef, useState } from "react";
import { COMPANY_DB, conditionMsg, docsOf, ruleCtx, say, vendorId, viewOf, type DocView } from "@/lib/dataset";
import { useDataset } from "@/lib/dataset-store";
import { useT, type T } from "@/lib/i18n";
import {
  DEFAULT_POLICY,
  RULE_FIELDS,
  RuleFileError,
  conditionError,
  evalRule,
  exportRules,
  fieldKind,
  isoDate,
  newRuleId,
  num,
  opsFor,
  parseRules,
  ruleErrors,
  type Condition,
  type CustomRule,
  type RuleField,
  type RuleOp,
} from "@/lib/rules";
import { PAD, type SectionProps } from "./RuleSections";
import { PILL_P, PILL_S, SELECT, SR, Switch, TR, fmtN } from "./ui";

const H3 = "mt-0 mb-0 text-[15px] leading-[22px] font-medium text-ink";
const LINK_BTN = `${TR} min-h-9 rounded-lg border-0 bg-transparent px-2 text-[13px] font-medium text-body hover:bg-hover`;
const INPUT = "box-border min-h-9 rounded-none border px-2.5 text-[13px] text-ink";

/** Vendors to pick from: name (or UID when the master has no name) and id. */
const VENDORS = COMPANY_DB.vendors
  .map((v) => ({ key: v.vendor_key, label: `${v.name ?? v.uid} · ${vendorId(v.vendor_key)}` }))
  .sort((a, b) => a.label.localeCompare(b.label));
const VENDOR_LABEL = new Map(VENDORS.map((v) => [v.key, v.label]));

/** The invoices of the shown data set with every built-in check on: what a rule is previewed on. */
function useViews(): DocView[] {
  const S = useDataset();
  return useMemo(() => docsOf(S.source).map((rec) => viewOf(rec, S.source, S.edits[rec.id], DEFAULT_POLICY)), [S.source, S.edits]);
}

/** How many of the invoices the rule would flag (applies and fails), and the first few vendor names. */
function flagged(r: CustomRule, views: DocView[]) {
  const hits = views.filter((v) => {
    const res = evalRule(r, v.flat, ruleCtx(v.vendor));
    return res.applies && !res.pass;
  });
  return { n: hits.length, names: [...new Set(hits.map((v) => v.flat.name).filter(Boolean))].slice(0, 3) as string[] };
}

/* ---------- conditions as typed in the editor ---------- */

/** A condition while it is edited: values stay text until the check is kept. */
type Draft = { field: RuleField; op: RuleOp; a: string; b: string };

const dmyOf = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : iso);

function toDraft(c: Condition): Draft {
  const kind = fieldKind(c.field);
  const show = (x: unknown) => (x == null ? "" : kind === "date" ? dmyOf(String(x)) : String(x));
  if (Array.isArray(c.value)) return c.op === "between" ? { field: c.field, op: c.op, a: show(c.value[0]), b: show(c.value[1]) } : { field: c.field, op: c.op, a: c.value.join(", "), b: "" };
  if (typeof c.value === "boolean") return { field: c.field, op: c.op, a: c.value ? "true" : "false", b: "" };
  return { field: c.field, op: c.op, a: show(c.value), b: "" };
}

/** The condition as stored: numbers, ISO dates, lists. Text that doesn't parse stays text, so validation can say so. */
function fromDraft(d: Draft): Condition {
  const kind = fieldKind(d.field);
  const one = (s: string) => {
    if (kind === "number") return isNaN(num(s)) ? s : num(s);
    if (kind === "date") return isoDate(s) ?? s;
    return s.trim();
  };
  if (d.op === "empty" || d.op === "not_empty") return { field: d.field, op: d.op };
  if (kind === "bool") return { field: d.field, op: d.op, value: d.a !== "false" };
  if (d.op === "between") return { field: d.field, op: d.op, value: [one(d.a), one(d.b)] };
  if (d.op === "in" || d.op === "not_in")
    return {
      field: d.field,
      op: d.op,
      value: d.a
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
    };
  return { field: d.field, op: d.op, value: one(d.a) };
}

type Editing = { rule: CustomRule; when: Draft[]; require: Draft[]; isNew: boolean; tried: boolean };

const blankDraft = (): Draft => ({ field: "total_chf", op: "lt", a: "", b: "" });
const startEdit = (r: CustomRule, isNew: boolean): Editing => ({ rule: r, when: r.when.map(toDraft), require: r.require.map(toDraft), isNew, tried: false });
const ruleOf = (e: Editing): CustomRule => ({ ...e.rule, when: e.when.map(fromDraft), require: e.require.map(fromDraft) });

/** The rule's conditions in words: "Total in CHF is below 50'000". */
function Summary({ r, t }: { r: CustomRule; t: T }) {
  return <>{t("Passes when {conditions}", { conditions: r.require.map((c) => say(conditionMsg(c), t)).join(t(" and ")) })}</>;
}

/* ---------- the section ---------- */

export function CustomChecksSection({ v, set }: SectionProps) {
  const t = useT();
  const views = useViews();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const rules = v.customRules;
  const setRules = (next: CustomRule[]) => set("customRules", next);

  const counts = useMemo(() => new Map(rules.map((r) => [r.id, flagged(r, views).n])), [rules, views]);

  const exportFile = () => {
    const url = URL.createObjectURL(new Blob([exportRules(rules)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "custom-checks.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const importFile = async (f: File) => {
    try {
      const got = parseRules(await f.text());
      const ids = new Set(rules.map((r) => r.id));
      setRules([...rules, ...got.map((r) => (ids.has(r.id) ? { ...r, id: newRuleId() } : r))]);
      setNote({ ok: true, text: got.length === 1 ? t("1 check imported. Save to apply it.") : t("{n} checks imported. Save to apply them.", { n: got.length }) });
    } catch (e) {
      setNote({ ok: false, text: e instanceof RuleFileError ? t(e.en, e.vars) : t("The file is not JSON.") });
    }
  };

  const add = () => {
    setNote(null);
    setEditing({ ...startEdit({ id: newRuleId(), name: "", enabled: true, scope: "all", when: [], require: [], effect: "review", message: "" }, true), require: [blankDraft()] });
  };

  const toggle = (id: string) => setRules(rules.map((x) => (x.id === id ? { ...x, enabled: !x.enabled } : x)));

  return (
    <div className={`${PAD} flex flex-col gap-3`}>
      {editing?.isNew && <Editor e={editing} setE={setEditing} views={views} onDone={(r) => setRules([r, ...rules])} />}

      {rules.length === 0 && !editing && <p className="m-0 text-muted">{t("No custom checks yet.")}</p>}

      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {rules.map((r) =>
          editing && !editing.isNew && editing.rule.id === r.id ? (
            <li key={r.id}>
              <Editor e={editing} setE={setEditing} views={views} onDone={(nr) => setRules(rules.map((x) => (x.id === r.id ? nr : x)))} />
            </li>
          ) : (
            <li key={r.id} className={`group flex items-center gap-4 rounded-lg border px-4 py-3 ${r.enabled ? "border-line-strong bg-white" : "border-[rgba(23,23,23,0.10)]"}`}>
              <div className="min-w-0 flex-1">
                <div id={"cc-" + r.id} className={`font-medium [overflow-wrap:anywhere] ${r.enabled ? "text-ink" : "text-muted"}`}>
                  {r.name}
                  <span className={`ml-2 inline-block rounded px-1.5 align-[1px] text-xs font-medium ${r.effect === "block" ? "bg-stop-bg text-stop" : "bg-review-bg text-review"}`}>
                    {r.effect === "block" ? t("Don't pay") : t("Needs review")}
                  </span>
                </div>
                <div className="text-[13px] [overflow-wrap:anywhere] text-muted">
                  <Summary r={r} t={t} />
                </div>
              </div>
              <span className={`num flex-none text-[13px] max-[720px]:hidden ${r.enabled ? "text-body" : "text-muted"}`}>
                {t("Flags {k} of {n}", { k: fmtN(counts.get(r.id) ?? 0, 0), n: fmtN(views.length, 0) })}
              </span>
              <div className="flex flex-none gap-1">
                <button type="button" disabled={!!editing} onClick={() => setEditing(startEdit(r, false))} className={`${LINK_BTN} disabled:text-muted`}>
                  {t("Edit")}
                </button>
                <button type="button" disabled={!!editing} onClick={() => setRules(rules.filter((x) => x.id !== r.id))} className={`${LINK_BTN} text-stop disabled:text-muted`}>
                  {t("Delete")}
                </button>
              </div>
              <Switch on={r.enabled} onToggle={() => toggle(r.id)} labelledBy={"cc-" + r.id} />
            </li>
          ),
        )}
      </ul>

      <div className={`flex flex-wrap items-center justify-between gap-2 ${editing ? "hidden" : ""}`}>
        <button type="button" onClick={add} className={`${PILL_P} px-4`}>
          + {t("Add check")}
        </button>
        <div className="flex gap-1">
          <button type="button" onClick={() => file.current?.click()} className={LINK_BTN}>
            {t("Import")}
          </button>
          <button type="button" onClick={exportFile} disabled={!rules.length} className={`${LINK_BTN} disabled:text-muted`}>
            {t("Export")}
          </button>
          <label className={SR}>
            {t("Import checks from a file")}
            <input
              ref={file}
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importFile(f);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>
      {note && (
        <p role="status" className={`m-0 text-[13px] ${note.ok ? "text-pay" : "text-stop"}`}>
          {note.text}
        </p>
      )}
    </div>
  );
}

/* ---------- the editor ---------- */

function Editor({ e, setE, views, onDone }: { e: Editing; setE: (e: Editing | null) => void; views: DocView[]; onDone: (r: CustomRule) => void }) {
  const t = useT();
  const r = ruleOf(e);
  const errors = ruleErrors(r);
  const preview = flagged(r, views);
  const valid = errors.length === 0;
  const idp = "ed-" + e.rule.id;
  const patch = (p: Partial<CustomRule>) => setE({ ...e, rule: { ...e.rule, ...p } });

  const done = () => {
    if (!valid) return setE({ ...e, tried: true });
    onDone({ ...r, name: r.name.trim(), message: r.message.trim() });
    setE(null);
  };

  const pickable = VENDORS.filter((x) => !(Array.isArray(e.rule.scope) && e.rule.scope.includes(x.key)));
  // Rarely needed: kept out of the way unless the check already uses them.
  const [more, setMore] = useState(e.when.length > 0 || e.rule.scope !== "all");
  const LABEL = "mb-1 block text-[13px] font-medium text-ink";

  return (
    <div className="rounded-lg border border-line-strong bg-white p-4 max-[720px]:p-3" role="group" aria-labelledby={idp + "-h"}>
      <h3 id={idp + "-h"} className={`${H3} mb-3`}>
        {e.isNew ? t("New custom check") : t("Edit custom check")}
      </h3>

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-[2_1_260px]">
          <label htmlFor={idp + "-name"} className={LABEL}>
            {t("Name")}
          </label>
          <input
            id={idp + "-name"}
            value={e.rule.name}
            onChange={(x) => patch({ name: x.target.value })}
            placeholder={t("For example: Large invoice")}
            aria-invalid={e.tried && !r.name.trim()}
            className={`${INPUT} w-full ${e.tried && !r.name.trim() ? "border-stop" : "border-line-strong"}`}
          />
        </div>
        <div role="radiogroup" aria-label={t("When it fails")} className="flex flex-none rounded-lg bg-hover p-0.5">
          {(["review", "block"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={e.rule.effect === k}
              onClick={() => patch({ effect: k })}
              className={`${TR} min-h-8 rounded-md border-0 px-3 text-[13px] font-medium ${e.rule.effect === k ? (k === "block" ? "bg-white text-stop shadow-sm" : "bg-white text-review shadow-sm") : "bg-transparent text-muted"}`}
            >
              {k === "block" ? t("Don't pay") : t("Needs review")}
            </button>
          ))}
        </div>
      </div>

      <Conditions title={t("The invoice passes when")} list={e.require} tried={e.tried} onChange={(require) => setE({ ...e, require })} required />

      <div className="mt-4">
        <label htmlFor={idp + "-msg"} className={LABEL}>
          {t("Message when it fails")}
        </label>
        <input
          id={idp + "-msg"}
          value={e.rule.message}
          onChange={(x) => patch({ message: x.target.value })}
          placeholder={t("For example: Needs a second approver.")}
          aria-invalid={e.tried && !r.message.trim()}
          className={`${INPUT} w-full ${e.tried && !r.message.trim() ? "border-stop" : "border-line-strong"}`}
        />
      </div>

      {!more ? (
        <button type="button" onClick={() => setMore(true)} className={`${LINK_BTN} mt-2 [margin-left:-8px] text-muted`}>
          + {t("More options")}
        </button>
      ) : (
        <>
          <fieldset className="m-0 mt-4 border-0 p-0">
            <legend className="mb-1 p-0 text-[13px] font-medium text-ink">{t("Vendors")}</legend>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-body">
              <label className="inline-flex min-h-9 items-center gap-2">
                <input type="radio" name={idp + "-scope"} checked={e.rule.scope === "all"} onChange={() => patch({ scope: "all" })} className="accent-ink" />
                {t("All vendors")}
              </label>
              <label className="inline-flex min-h-9 items-center gap-2">
                <input type="radio" name={idp + "-scope"} checked={e.rule.scope !== "all"} onChange={() => patch({ scope: Array.isArray(e.rule.scope) ? e.rule.scope : [] })} className="accent-ink" />
                {t("Only these vendors")}
              </label>
            </div>
            {Array.isArray(e.rule.scope) && (
              <div className="mt-2 flex flex-col gap-2">
                {e.rule.scope.length > 0 && (
                  <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                    {e.rule.scope.map((k) => (
                      <li key={k} className="inline-flex items-center gap-1 rounded-lg bg-hover py-0.5 pr-1 pl-2.5 text-[13px] text-ink">
                        {VENDOR_LABEL.get(k) ?? vendorId(k)}
                        <button
                          type="button"
                          aria-label={t("Remove {vendor}", { vendor: VENDOR_LABEL.get(k) ?? vendorId(k) })}
                          onClick={() => patch({ scope: (e.rule.scope as number[]).filter((x) => x !== k) })}
                          className={`${TR} flex h-7 w-7 items-center justify-center rounded-md border-0 bg-transparent text-muted hover:bg-white hover:text-ink`}
                        >
                          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                            <path d="M18 6 6 18" />
                            <path d="m6 6 12 12" />
                          </svg>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div>
                  <label htmlFor={idp + "-vendor"} className={SR}>
                    {t("Add a vendor")}
                  </label>
                  <select
                    id={idp + "-vendor"}
                    value=""
                    onChange={(x) => x.target.value && patch({ scope: [...(e.rule.scope as number[]), Number(x.target.value)] })}
                    className={`${SELECT} max-w-full ${e.tried && !e.rule.scope.length ? "border-stop" : ""}`}
                  >
                    <option value="">{t("Add a vendor…")}</option>
                    {pickable.map((x) => (
                      <option key={x.key} value={x.key}>
                        {x.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </fieldset>
          <Conditions title={t("Only when (optional)")} list={e.when} tried={e.tried} onChange={(when) => setE({ ...e, when })} />
        </>
      )}

      <div role="status" className="num mt-4 rounded-md bg-page px-3 py-2 text-[13px] text-body">
        {valid ? t("Flags {k} of {n} invoices.", { k: fmtN(preview.n, 0), n: fmtN(views.length, 0) }) : t("Preview shows when complete.")}
      </div>

      {e.tried && errors.length > 0 && (
        <ul role="alert" className="m-0 mt-3 list-none p-0 text-[13px] text-stop">
          {errors.map((x) => (
            <li key={x}>{t(x)}</li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => setE(null)} className={`${PILL_S} px-4`}>
          {t("Cancel")}
        </button>
        <button type="button" onClick={done} className={`${PILL_P} px-4`}>
          {e.isNew ? t("Add check") : t("Done")}
        </button>
      </div>
    </div>
  );
}

function Conditions({
  title,
  list,
  tried,
  onChange,
  required = false,
}: {
  title: string;
  list: Draft[];
  tried: boolean;
  onChange: (l: Draft[]) => void;
  required?: boolean;
}) {
  const t = useT();
  const upd = (i: number, d: Partial<Draft>) => onChange(list.map((x, j) => (j === i ? { ...x, ...d } : x)));

  return (
    <fieldset className="m-0 mt-4 border-0 p-0">
      <legend className="mb-2 p-0 text-[13px] font-medium text-ink">{title}</legend>
      {list.length === 0 && required && tried && <p className="mt-0 mb-2 text-[13px] text-stop">{t("Add at least one condition.")}</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {list.map((d, i) => {
          const kind = fieldKind(d.field);
          const ops = opsFor(kind);
          const err = tried ? conditionError(fromDraft(d)) : null;
          const n = i + 1;
          const valueInput = (which: "a" | "b", label: string) => (
            <input
              aria-label={label}
              value={d[which]}
              onChange={(x) => upd(i, { [which]: x.target.value })}
              inputMode={kind === "number" ? "decimal" : undefined}
              placeholder={kind === "date" ? "dd.mm.yyyy" : d.op === "in" || d.op === "not_in" ? "CHF, EUR" : d.op === "matches" ? "^CH" : ""}
              aria-invalid={!!err}
              className={`${kind === "number" ? "num text-right" : ""} ${INPUT} w-[140px] min-w-0 flex-[1_1_120px] ${err ? "border-stop" : "border-line-strong"}`}
            />
          );
          return (
            <li key={i} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={t("Field, condition {n}", { n })}
                  value={d.field}
                  onChange={(x) => {
                    const field = x.target.value as RuleField;
                    const k = fieldKind(field);
                    const op = opsFor(k).some(([o]) => o === d.op) ? d.op : opsFor(k)[0][0];
                    upd(i, { field, op, ...(k === "bool" ? { a: "true" } : {}) });
                  }}
                  className={`${SELECT} max-w-full min-w-0 flex-[1_1_180px]`}
                >
                  {RULE_FIELDS.map(([k, label]) => (
                    <option key={k} value={k}>
                      {t(label)}
                    </option>
                  ))}
                </select>
                <select aria-label={t("Test, condition {n}", { n })} value={d.op} onChange={(x) => upd(i, { op: x.target.value as RuleOp })} className={`${SELECT} min-w-0 flex-[1_1_150px]`}>
                  {ops.map(([o, tpl]) => (
                    <option key={o} value={o}>
                      {t(tpl, { field: "", value: "" }).replace(/\s+/g, " ").trim() || o}
                    </option>
                  ))}
                </select>
                {kind === "bool" ? (
                  <select aria-label={t("Value, condition {n}", { n })} value={d.a === "false" ? "false" : "true"} onChange={(x) => upd(i, { a: x.target.value })} className={SELECT}>
                    <option value="true">{t("yes")}</option>
                    <option value="false">{t("no")}</option>
                  </select>
                ) : d.op === "between" ? (
                  <>
                    {valueInput("a", t("From, condition {n}", { n }))}
                    <span className="text-body">{t("and")}</span>
                    {valueInput("b", t("To, condition {n}", { n }))}
                  </>
                ) : d.op === "empty" || d.op === "not_empty" ? null : (
                  valueInput("a", t("Value, condition {n}", { n }))
                )}
                <button
                  type="button"
                  aria-label={t("Remove condition {n}", { n })}
                  onClick={() => onChange(list.filter((_, j) => j !== i))}
                  className={`${TR} flex h-9 w-9 flex-none items-center justify-center rounded-lg border-0 bg-transparent text-muted hover:bg-hover hover:text-ink`}
                >
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </svg>
                </button>
              </div>
              {err && <span className="text-[13px] text-stop">{t(err)}</span>}
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={() => onChange([...list, blankDraft()])} className={`${LINK_BTN} mt-1 [margin-left:-8px]`}>
        + {t("Add condition")}
      </button>
    </fieldset>
  );
}
