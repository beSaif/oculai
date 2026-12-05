import { EXPORT_FORMATS, MODEL_ROWS, type SettingsValues } from "@/data/settings";
import { PAD, type SectionProps } from "./RuleSections";
import { useT } from "@/lib/i18n";
import { PILL_S, SELECT, TEXT_INPUT } from "./ui";

const DIVIDER = "border-b border-[rgba(23,23,23,0.10)]";

export function ModelsSection({ health, runHealth }: { health: "idle" | "busy" | "done"; runHealth: () => void }) {
  const t = useT();
  return (
    <div className={`${PAD} flex flex-col gap-5`}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 rounded-lg border border-[rgba(23,23,23,0.10)] bg-page px-5 py-4">
        <div className="min-w-0 flex-[1_1_360px]">
          <div className="text-lg leading-[26px] font-medium text-ink">{t("Runs on-prem")}</div>
          <p className="mt-1 mb-0 text-body">{t("No data leaves your network. No closed APIs at runtime.")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span role="status" className="inline-flex items-center gap-1.5 rounded-lg bg-pay-bg px-3 py-1 text-[13px] text-pay">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            {health === "done" ? t("Healthy · last check just now") : t("Healthy · last check {n} min ago", { n: 2 })}
          </span>
          <button type="button" onClick={runHealth} disabled={health === "busy"} className={`${PILL_S} px-3.5`}>
            {health === "busy" ? t("Checking…") : t("Run health check")}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-[13px]">
          <thead>
            <tr className="text-left text-muted">
              <th scope="col" className={`${DIVIDER} py-2 pr-3 pl-0 font-medium`}>
                {t("Job")}
              </th>
              <th scope="col" className={`${DIVIDER} px-3 py-2 font-medium`}>
                {t("Model")}
              </th>
              <th scope="col" className={`${DIVIDER} px-3 py-2 font-medium`}>
                {t("Runs on")}
              </th>
              <th scope="col" className={`${DIVIDER} py-2 pr-0 pl-3 font-medium`}>
                {t("Status")}
              </th>
            </tr>
          </thead>
          <tbody>
            {MODEL_ROWS.map((m) => (
              <tr key={m.job}>
                <td className={`${DIVIDER} py-3 pr-3 pl-0 align-top`}>
                  <div className="font-medium text-ink">{t(m.job)}</div>
                  <div className="text-muted">{t(m.what)}</div>
                </td>
                <td className={`${DIVIDER} p-3 align-top`}>
                  <div className="text-ink">{t(m.model)}</div>
                  <div className="mono text-xs text-muted">{t(m.detail)}</div>
                </td>
                <td className={`${DIVIDER} mono p-3 align-top text-xs text-body`}>{m.host}</td>
                <td className={`${DIVIDER} py-3 pr-0 pl-3 align-top whitespace-nowrap`}>
                  <span className="inline-flex items-center gap-1.5 text-pay">
                    <span aria-hidden="true" className="h-2 w-2 rounded-sm bg-pay" />
                    {t("Running")}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-x-6 gap-y-4">
        <div>
          <dt className="text-[13px] text-muted">{t("GPU host")}</dt>
          <dd className="mono mx-0 mt-0.5 mb-0 text-[13px] text-ink">gpu-01.internal (1 × RTX PRO 6000 · 19.05 GB bs=1)</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">{t("Outbound internet from the host")}</dt>
          <dd className="mx-0 mt-0.5 mb-0 text-ink">{t("Blocked by firewall")}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">{t("Model weights")}</dt>
          <dd className="mx-0 mt-0.5 mb-0 text-ink">{t("Open weights, stored locally")}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">{t("Average time per invoice")}</dt>
          <dd className="num mx-0 mt-0.5 mb-0 text-ink">{t("{pdf} s per PDF, {scan} s per scan ({rate} invoices/hr in batch)", { pdf: 11.8, scan: 18.2, rate: "3,471" })}</dd>
        </div>
      </dl>
    </div>
  );
}

export function IntegrationsSection({
  v,
  set,
  exportFile,
  testExport,
}: SectionProps & { exportFile: string; testExport: () => void }) {
  const t = useT();
  return (
    <div className={`${PAD} flex flex-col gap-5`}>
      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-1 p-0 font-medium text-ink">{t("ERP export for released payments")}</legend>
        <p className="mt-0 mb-2.5 text-[13px] text-muted">{t("One file per run, written to a folder your ERP or e-banking picks up.")}</p>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-2">
          {EXPORT_FORMATS.map(([id, label, desc, disabled]) => {
            const on = v.exportFmt === id;
            return (
              <label
                key={id}
                className={`flex items-start gap-2.5 border px-3.5 py-3 ${disabled ? "cursor-not-allowed opacity-70" : "cursor-pointer"} ${
                  on ? "border-ink bg-hover" : "border-[rgba(23,23,23,0.10)] bg-white"
                }`}
              >
                <input
                  type="radio"
                  name="fmt"
                  value={id}
                  checked={on}
                  disabled={disabled}
                  onChange={() => set("exportFmt", id)}
                  className="mt-0.5 mb-0 h-4 w-4 flex-none accent-ink disabled:cursor-not-allowed"
                />
                <span className="min-w-0">
                  <span className="block font-medium text-ink">{t(label)}</span>
                  <span className="block text-[13px] text-muted">{t(desc)}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-x-6 gap-y-4">
        <div>
          <label htmlFor="exp-path" className="mb-1 block font-medium text-ink">
            {t("Export folder")}
          </label>
          <input
            id="exp-path"
            type="text"
            value={v.exportPath}
            onChange={(e) => set("exportPath", e.target.value)}
            placeholder="/srv/ap/export"
            className={TEXT_INPUT}
          />
        </div>
        <div>
          <label htmlFor="exp-when" className="mb-1 block font-medium text-ink">
            {t("When")}
          </label>
          <select
            id="exp-when"
            value={v.exportWhen}
            onChange={(e) => set("exportWhen", e.target.value as SettingsValues["exportWhen"])}
            className={`${SELECT} w-full`}
          >
            <option value="release">{t("Right after each release")}</option>
            <option value="daily">{t("Daily at 17:00")}</option>
          </select>
        </div>
        {v.exportFmt === "pain" && (
          <div>
            <label htmlFor="debtor" className="mb-1 block font-medium text-ink">
              {t("Pay from account (IBAN)")}
            </label>
            <input
              id="debtor"
              type="text"
              value={v.debtorIban}
              onChange={(e) => set("debtorIban", e.target.value)}
              placeholder="CH00 0000 0000 0000 0000 0"
              className={TEXT_INPUT}
            />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" onClick={testExport} className={`${PILL_S} px-4`}>
          {t("Write a test file")}
        </button>
        <span role="status" className="mono text-xs [overflow-wrap:anywhere] text-pay">
          {exportFile && t("Wrote {file} (0 payments, test only)", { file: exportFile })}
        </span>
      </div>

      <div className="border-t border-[rgba(23,23,23,0.10)] pt-4">
        <div className="mb-2 font-medium text-ink">{t("Intake")}</div>
        <ul className="m-0 list-none p-0">
          <li className={`${DIVIDER} flex flex-wrap justify-between gap-2 py-2.5`}>
            <span>
              {t("Email forwarding")} <span className="mono text-[13px] text-ink">ap-inbox@yourcompany.ch</span>
            </span>
            <span className="text-pay">{t("Connected")}</span>
          </li>
          <li className={`${DIVIDER} flex flex-wrap justify-between gap-2 py-2.5`}>
            <span>
              {t("Scanner folder")} <span className="mono text-[13px] text-ink">/srv/ap/scans</span>
            </span>
            <span className="text-pay">{t("Connected")}</span>
          </li>
        </ul>
      </div>
    </div>
  );
}
