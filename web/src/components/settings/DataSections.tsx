import { DB_TABLES, type SettingsValues } from "@/data/settings";
import { PAD, type SectionProps } from "./RuleSections";
import { PILL_S, SELECT, TEXT_INPUT } from "./ui";

export type TestState = "idle" | "testing" | "ok" | "fail";

const DIVIDER = "border-b border-[rgba(23,23,23,0.10)]";

export function VendorSection({
  v,
  set,
  err,
  test,
  dbBroken,
  testConn,
  setDbPath,
}: SectionProps & { test: TestState; dbBroken: boolean; testConn: () => void; setDbPath: (p: string) => void }) {
  const testing = test === "testing";
  const testMsg =
    test === "ok"
      ? "Connected · 4 tables found · read-only · 38 ms"
      : test === "fail"
        ? "Couldn't open " + v.dbPath + ". Check the path and that ap-service can read the file."
        : testing
          ? "Connecting…"
          : dbBroken
            ? "Last connection failed at 09:38."
            : "Not tested since the last change.";
  const testColor = err.dbPath
    ? "text-stop"
    : test === "ok"
      ? "text-pay"
      : test === "fail" || (dbBroken && test === "idle")
        ? "text-stop"
        : "text-muted";

  return (
    <div className={`${PAD} flex flex-col gap-5`}>
      <div>
        <label htmlFor="db-path" className="block font-medium text-ink">
          Company database (SQLite)
        </label>
        <p className="mt-0.5 mb-2 text-[13px] text-muted">
          Read-only. Holds vendor master, bank details, past payments and purchase orders.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            id="db-path"
            type="text"
            value={v.dbPath}
            onChange={(e) => setDbPath(e.target.value)}
            placeholder="/srv/ap/data/company.sqlite"
            aria-invalid={err.dbPath}
            aria-describedby="db-msg"
            className={`mono box-border min-h-9 min-w-0 flex-[1_1_320px] rounded-none border bg-white px-3 text-[13px] text-ink ${
              err.dbPath || test === "fail" ? "border-stop" : "border-line-strong"
            }`}
          />
          <button type="button" onClick={testConn} disabled={testing} className={`${PILL_S} px-4`}>
            {testing ? "Testing…" : "Test connection"}
          </button>
        </div>
        <div id="db-msg" role="status" className={`mt-2 flex items-start gap-1.5 text-[13px] leading-5 ${testColor}`}>
          {test === "ok" && (
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          )}
          {test === "fail" && (
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          )}
          <span>{err.dbPath ? "Enter the path to the SQLite file." : testMsg}</span>
        </div>
      </div>

      <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-x-6 gap-y-4">
        <div>
          <dt className="text-[13px] text-muted">Last sync</dt>
          <dd className={`mx-0 mt-0.5 mb-0 ${dbBroken ? "text-stop" : "text-ink"}`}>
            {dbBroken ? "Failed at 09:38 · last good sync 09:23" : "4 Dec 2026, 09:40 · 214 vendors"}
          </dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">
            <label htmlFor="sync-every">Sync</label>
          </dt>
          <dd className="mx-0 mt-0.5 mb-0">
            <select
              id="sync-every"
              value={v.syncEvery}
              onChange={(e) => set("syncEvery", e.target.value as SettingsValues["syncEvery"])}
              className={SELECT}
            >
              <option value="15">Every 15 minutes</option>
              <option value="60">Every hour</option>
              <option value="night">Nightly at 02:00</option>
            </select>
          </dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">Access</dt>
          <dd className="mx-0 mt-0.5 mb-0 text-ink">
            Read-only, user <span className="mono text-[13px]">ap-service</span>
          </dd>
        </div>
      </dl>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] border-collapse text-[13px]">
          <caption className="pb-2 text-left text-sm font-medium text-ink">Tables used for the checks</caption>
          <thead>
            <tr className="text-left text-muted">
              <th scope="col" className={`${DIVIDER} py-2 pr-3 pl-0 font-medium`}>
                Table
              </th>
              <th scope="col" className={`${DIVIDER} px-3 py-2 font-medium`}>
                Used for
              </th>
              <th scope="col" className={`${DIVIDER} py-2 pr-0 pl-3 text-right font-medium`}>
                Rows
              </th>
            </tr>
          </thead>
          <tbody>
            {DB_TABLES.map((tb) => (
              <tr key={tb.name}>
                <td className={`${DIVIDER} mono py-2.5 pr-3 pl-0 text-ink`}>{tb.name}</td>
                <td className={`${DIVIDER} px-3 py-2.5`}>{tb.use}</td>
                <td className={`${DIVIDER} num py-2.5 pr-0 pl-3 text-right text-ink`}>{tb.rows}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function RetentionSection({ v, set }: SectionProps) {
  return (
    <div className={`${PAD} flex flex-col gap-0`}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 pb-4">
        <div className="min-w-0 flex-[1_1_320px]">
          <label htmlFor="ret-orig" className="font-medium text-ink">
            Original invoices
          </label>
          <div className="text-[13px] text-muted">
            Stored unchanged with their extracted fields, checks and decision. Swiss law requires 10 years for accounting
            records (OR art. 958f), so shorter isn&apos;t offered.
          </div>
        </div>
        <select id="ret-orig" value={v.keepOriginals} onChange={(e) => set("keepOriginals", e.target.value)} className={SELECT}>
          <option value="10">10 years</option>
          <option value="11">11 years</option>
          <option value="15">15 years</option>
        </select>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-t border-[rgba(23,23,23,0.10)] py-4">
        <div className="min-w-0 flex-[1_1_320px]">
          <label htmlFor="ret-logs" className="font-medium text-ink">
            Model logs
          </label>
          <div className="text-[13px] text-muted">
            Prompts, raw model output and OCR text used for debugging and accuracy reviews. The decision and its reason stay
            with the original.
          </div>
        </div>
        <select id="ret-logs" value={v.keepLogs} onChange={(e) => set("keepLogs", e.target.value)} className={SELECT}>
          <option value="30">30 days</option>
          <option value="90">90 days</option>
          <option value="180">180 days</option>
          <option value="365">1 year</option>
        </select>
      </div>
      <div className="border-t border-[rgba(23,23,23,0.10)] pt-4">
        <label htmlFor="arch" className="block font-medium text-ink">
          Archive location
        </label>
        <div className="mb-2 text-[13px] text-muted">A folder on your own storage. Write-once storage is recommended.</div>
        <input
          id="arch"
          type="text"
          value={v.archivePath}
          onChange={(e) => set("archivePath", e.target.value)}
          placeholder="/srv/ap/archive"
          className={`${TEXT_INPUT} max-w-[480px]`}
        />
        <p className="num mt-2 mb-0 text-[13px] text-muted">Oldest original: 6 Jan 2017 · 41&apos;208 documents · 18.4 GB</p>
      </div>
    </div>
  );
}
