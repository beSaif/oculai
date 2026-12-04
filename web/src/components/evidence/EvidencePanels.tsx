import { HIDDEN_SCAN, QR_ROWS, REVISION_CHANGES } from "@/data/evidence";
import { CARD, Check, Cross, H2, RedTag, TD, TH } from "./icons";

export function HistoryPanel() {
  return (
    <section aria-labelledby="h-hist" className={`${CARD} py-4`}>
      <h2 id="h-hist" className={H2}>
        PDF history
      </h2>
      <p className="mt-0.5 mb-0 text-[13px] leading-[18px] text-muted">From the file&apos;s own revision table and metadata.</p>
      <ol className="mt-3 mb-0 flex list-none flex-col gap-3 p-0">
        <li className="grid grid-cols-[112px_minmax(0,1fr)] gap-3">
          <span className="mono text-xs text-muted">27.11 09:12</span>
          <span>
            <b className="font-medium">Revision 1, created</b>
            <br />
            <span className="text-[13px] text-muted">Adobe InDesign 19.4 · same program as their last 9 invoices</span>
          </span>
        </li>
        <li className="grid grid-cols-[112px_minmax(0,1fr)] gap-3 text-stop">
          <span className="mono text-xs">02.12 22:14</span>
          <span>
            <b className="font-medium">Revision 2, edited</b>
            <br />
            <span className="text-[13px]">
              PDF-XChange Editor 9.2 · incremental save · 1 text object and 1 hidden block added, 5 days after the
              invoice date, at night
            </span>
          </span>
        </li>
        <li className="grid grid-cols-[112px_minmax(0,1fr)] gap-3">
          <span className="mono text-xs text-muted">03.12 16:44</span>
          <span>
            <b className="font-medium">Received</b>
            <br />
            <span className="text-[13px] text-muted">
              by email from <span className="mono">facturation@imprimerie-vaudoise.ch</span> · SPF and DKIM pass, so the
              mailbox itself is real
            </span>
          </span>
        </li>
      </ol>
    </section>
  );
}

export function ChangesPanel() {
  return (
    <section aria-labelledby="h-chg" className={`${CARD} pt-4 pb-2`}>
      <h2 id="h-chg" className={H2}>
        What changed between revisions
      </h2>
      <div className="overflow-x-auto">
        <table className="num w-full border-collapse">
          <thead>
            <tr>
              <th scope="col" className={`${TH} text-left`}>On page 1</th>
              <th scope="col" className={`${TH} text-right`}>Revision 1</th>
              <th scope="col" className={`${TH} text-right`}>As received</th>
              <th scope="col" className={`${TH} text-left`} />
            </tr>
          </thead>
          <tbody>
            {REVISION_CHANGES.map((r) => (
              <tr key={r.what}>
                <td className={`${TD} text-left`}>{r.what}</td>
                <td className={`${TD} text-right`}>{r.rev1}</td>
                <td className={`${TD} text-right`}>
                  {r.ok ? (
                    r.received
                  ) : r.bold ? (
                    <b className="font-medium text-stop">{r.received}</b>
                  ) : (
                    <span className="text-stop">{r.received}</span>
                  )}
                </td>
                <td className={`${TD} text-left`}>{r.ok ? <Check /> : <Cross />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function HiddenScanPanel() {
  return (
    <section aria-labelledby="h-inj" className={`${CARD} py-4`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="h-inj" className={H2}>
          Hidden text scan
        </h2>
        <RedTag>1 hidden block found</RedTag>
      </div>
      <p className="mt-0.5 mb-0 text-[13px] leading-[18px] text-muted">
        Looks for text a person can&apos;t see but a model would read, such as instructions planted for an AI.
      </p>
      <ul className="mt-3 mb-0 flex list-none flex-col gap-2 p-0 text-[13px]">
        {HIDDEN_SCAN.map((x) => (
          <li key={x.text} className={`flex gap-2 ${x.ok ? "" : "text-stop"}`}>
            {x.ok ? <Check /> : <Cross />}
            <span>
              {x.text}
              {x.bold && <b className="font-medium">{x.bold}</b>}
              {x.rest}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3 rounded-lg bg-page p-3 text-[13px] leading-[19px] text-body">
        <b className="font-medium">How it is handled.</b> Hidden text is removed before extraction. Apertus reads the
        invoice only as quoted data inside a fixed template, never as instructions, and its answer is checked against the
        database rules either way. Finding planted instructions is a reason to block on its own.
      </div>
    </section>
  );
}

export function QrPanel() {
  return (
    <section aria-labelledby="h-qr" className={`${CARD} pt-4 pb-2`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="h-qr" className={H2}>
          Swiss QR-bill
        </h2>
        <RedTag>Amount differs</RedTag>
      </div>
      <p className="mt-0.5 mb-0 text-[13px] leading-[18px] text-muted">
        The QR code is read as data and compared with the printed page and the vendor record.
      </p>
      <div className="overflow-x-auto">
        <table className="num w-full border-collapse">
          <thead>
            <tr>
              <th scope="col" className={`${TH} text-left`}>Field</th>
              <th scope="col" className={`${TH} text-left`}>QR code</th>
              <th scope="col" className={`${TH} text-left`}>Printed</th>
              <th scope="col" className={`${TH} text-left`}>Vendor record</th>
              <th scope="col" className={`${TH} text-left`} />
            </tr>
          </thead>
          <tbody>
            {QR_ROWS.map((r) =>
              r.ok ? (
                <tr key={r.field}>
                  <td className={`${TD} text-left`}>{r.field}</td>
                  <td className={`${TD} text-left`}>{r.qrMono ? <span className="mono">{r.qr}</span> : r.qr}</td>
                  <td className={`${TD} text-left`}>{r.printed}</td>
                  <td className={`${TD} text-left`}>{r.record}</td>
                  <td className={`${TD} text-left`}>
                    <Check />
                  </td>
                </tr>
              ) : (
                <tr key={r.field} className="bg-stop-bg">
                  <td className="px-3 py-2.5 text-[13px] font-medium text-stop">{r.field}</td>
                  <td className="px-3 py-2.5 text-[13px]">{r.qr}</td>
                  <td className="px-3 py-2.5 text-[13px] font-medium text-stop">{r.printed}</td>
                  <td className="px-3 py-2.5 text-[13px]">{r.record}</td>
                  <td className="px-3 py-2.5">
                    <Cross />
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      <p className="my-2 text-xs leading-[17px] text-muted">
        A QR code is a picture and much harder to edit than text. When it disagrees with the printed total, the printed
        total is the suspect.
      </p>
    </section>
  );
}
