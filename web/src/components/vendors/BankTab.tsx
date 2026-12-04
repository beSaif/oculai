import Link from "next/link";
import type { FormEvent } from "react";
import type { VendorRecord } from "@/data/vendors";
import { routes } from "@/lib/routes";
import { BTN_DARK, BTN_GHOST, BTN_RED, ErrIcon, FADE, H3, IconClock, IconNo, IconOk, Pill, type Tone } from "./ui";
import type { SetV, VState } from "./VendorsScreen";

const dd = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const NOW = "4 Dec 2026, 10:42";
const TH = "px-3 text-left text-[13px] font-medium text-body";
const FORM = `mt-4 flex flex-col gap-3.5 rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-page p-4 ${FADE}`;
const inputCls = (bad: boolean) =>
  `box-border h-11 w-full max-w-[420px] rounded-[8px] border bg-white px-3.5 text-[14px] text-ink ${
    bad ? "border-stop" : "border-line-strong"
  }`;

interface Props {
  S: VState;
  set: SetV;
  m: VendorRecord;
  isLemaire: boolean;
  reqOpen: boolean;
}

export function BankTab({ S, set, m, isLemaire, reqOpen }: Props) {
  const reqStatus: [string, Tone, "ok" | "pending" | "bad"] =
    S.req === "verified"
      ? ["Verified, awaiting AP lead", "amber", "pending"]
      : S.req === "rejected"
        ? ["Rejected", "red", "bad"]
        : ["Pending, not verified", "amber", "pending"];

  const history = m.history.map((h) => {
    const s: [string, Tone, "ok" | "pending" | "bad"] =
      h.st === "request" ? reqStatus : h.st === "verified" ? ["Verified", "green", "ok"] : ["Replaced", "grey", "ok"];
    const check =
      h.st === "request"
        ? S.req === "verified"
          ? "Call-back to +41 22 318 44 10 · Saif K., 4 Dec 10:42"
          : S.req === "rejected"
            ? "Rejected · Saif K., 4 Dec 10:42"
            : h.check
        : h.check;
    return { ...h, check, status: s[0], tone: s[1], kind: s[2] };
  });

  const whoBad = S.triedSubmit && S.mode === "verify" && S.who.trim().length < 3;
  const rejBad = S.triedSubmit && S.mode === "reject" && !S.rejectReason;

  const cancelFlow = () => set({ mode: null, err: "", triedSubmit: false, outcome: "", who: "", rejectReason: "" });

  const submitVerify = (ev: FormEvent) => {
    ev.preventDefault();
    if (!S.outcome) return set({ triedSubmit: true, err: "Choose what the supplier said on the call." });
    if (S.who.trim().length < 3)
      return set({
        triedSubmit: true,
        err: "Add the name of the person you spoke to, so the audit log can show who confirmed it.",
      });
    set({
      req: S.outcome === "confirmed" ? "verified" : "rejected",
      rejectReason: S.outcome === "denied" ? "denied" : S.rejectReason,
      mode: null,
      err: "",
      triedSubmit: false,
    });
  };

  const submitReject = (ev: FormEvent) => {
    ev.preventDefault();
    if (!S.rejectReason)
      return set({ triedSubmit: true, err: "Choose a reason. It goes into the audit log and the report to IT security." });
    set({ req: "rejected", mode: null, err: "", triedSubmit: false });
  };

  const errLine = (id?: string) =>
    S.err ? (
      <p id={id} role="alert" className="m-0 flex items-center gap-1.5 text-[13px] text-stop">
        <ErrIcon />
        {S.err}
      </p>
    ) : null;

  const verified = S.req === "verified";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-6">
        <div className="min-w-0 flex-[2_1_340px] rounded-[8px] border border-[rgba(23,23,23,0.10)] p-5">
          <h3 className={H3}>IBAN on file</h3>
          <p className="mono mt-1.5 mb-0 text-[18px] tracking-[0.02em] text-ink wrap-anywhere">{m.iban}</p>
          <dl className="mt-3 mb-0 grid grid-cols-[minmax(110px,auto)_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[14px]">
            <dt className="text-muted">Account holder</dt>
            <dd className="m-0 text-ink">{m.name}</dd>
            <dt className="text-muted">Bank</dt>
            <dd className="m-0 text-ink">{m.bank}</dd>
            <dt className="text-muted">Last verified</dt>
            <dd className="m-0 text-ink">{m.verified}</dd>
            <dt className="text-muted">Call-back number</dt>
            <dd className="num m-0 text-ink">
              {m.phone} <span className="text-muted">(from this record)</span>
            </dd>
          </dl>
        </div>
        <aside className="min-w-0 flex-[1_1_260px] rounded-[8px] border border-[rgba(23,23,23,0.10)] bg-page p-5">
          <h3 className={`${H3} mb-1.5 flex items-center gap-2`}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#262626" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />
            </svg>
            Safe practice
          </h3>
          <p className="m-0 text-body">
            Never verify a bank change using contact details from the same email. Call the number already in the vendor
            record, ask for someone you know, and read the new IBAN back to them.
          </p>
        </aside>
      </div>

      <div>
        <h3 className={`${H3} mb-2.5`}>Bank-details change history</h3>
        <div className="overflow-x-auto rounded-[8px] border border-[rgba(23,23,23,0.10)]">
          <table className="w-full min-w-[760px] border-collapse text-[14px]">
            <thead>
              <tr className="h-9 bg-hover">
                <th scope="col" className={TH}>Date</th>
                <th scope="col" className={TH}>Change</th>
                <th scope="col" className={TH}>Received via</th>
                <th scope="col" className={TH}>Verification</th>
                <th scope="col" className={TH}>Status</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h, i) => (
                <tr key={i} className="border-t border-[rgba(23,23,23,0.08)] align-top">
                  <td className="num px-3 py-2.5 whitespace-nowrap text-body">{dd(h.d)}</td>
                  <td className="px-3 py-2.5 text-ink">
                    {h.what}
                    <span className="mono mt-[2px] block text-[12px] text-body wrap-anywhere">{h.iban}</span>
                  </td>
                  <td className="px-3 py-2.5 text-body">{h.src}</td>
                  <td className="px-3 py-2.5 text-body">{h.check}</td>
                  <td className="px-3 py-2.5">
                    <Pill
                      tone={h.tone}
                      icon={h.kind === "ok" ? <IconOk /> : h.kind === "pending" ? <IconClock /> : <IconNo />}
                    >
                      {h.status}
                    </Pill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {isLemaire && (
        <div className="rounded-[8px] border border-[rgba(23,23,23,0.10)] p-5">
          <h3 className={H3}>Pending request</h3>
          <p className="mt-1 mb-0 text-body">
            IBAN change request received by email 2 Dec — not verified. Sender domain{" "}
            <span className="mono text-[13px]">bureau-lemaire-sa.ch</span> differs from the domain on file (
            <span className="mono text-[13px]">bureau-lemaire.ch</span>), and the email gives its own phone number to
            &quot;confirm&quot;.
          </p>
          <div className="mt-3 grid grid-cols-[minmax(80px,auto)_minmax(0,1fr)] gap-x-4 gap-y-1 text-[14px]">
            <span className="text-muted">On file</span>
            <span className="mono text-[13px] text-ink wrap-anywhere">CH21 0900 0000 1520 4441 0</span>
            <span className="text-muted">Requested</span>
            <span className="mono text-[13px] text-stop wrap-anywhere">CH56 0483 5012 3456 7800 9</span>
          </div>

          {reqOpen && !S.mode && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => set({ mode: "verify", err: "", triedSubmit: false })}
                className={`inline-flex min-h-11 items-center gap-2 px-[22px] text-[14px] ${BTN_DARK}`}
              >
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
                </svg>
                Verify by phone call-back
              </button>
              <button
                type="button"
                onClick={() => set({ mode: "reject", err: "", triedSubmit: false })}
                className={`min-h-11 px-[22px] text-[14px] ${BTN_GHOST}`}
              >
                Reject
              </button>
            </div>
          )}

          {reqOpen && S.mode === "verify" && (
            <form onSubmit={submitVerify} noValidate className={FORM}>
              <div>
                <p className="m-0 font-medium text-ink">Step 1. Call the number on file</p>
                <p className="num mt-[2px] mb-0 text-[18px] text-ink">+41 22 318 44 10</p>
                <p className="mt-[2px] mb-0 text-[13px] text-muted">
                  From the vendor record since 14 Mar 2023. Do not use +41 78 640 21 93 from the email.
                </p>
              </div>
              <fieldset className="m-0 border-0 p-0">
                <legend className="mb-1.5 p-0 font-medium text-ink">Step 2. What did the supplier say?</legend>
                <label className="flex min-h-9 cursor-pointer items-center gap-2.5">
                  <input
                    type="radio"
                    name="outcome"
                    checked={S.outcome === "confirmed"}
                    onChange={() => set({ outcome: "confirmed" })}
                    className="m-0 h-[18px] w-[18px] accent-ink"
                  />
                  They confirmed the new IBAN, read back digit by digit
                </label>
                <label className="flex min-h-9 cursor-pointer items-center gap-2.5">
                  <input
                    type="radio"
                    name="outcome"
                    checked={S.outcome === "denied"}
                    onChange={() => set({ outcome: "denied" })}
                    className="m-0 h-[18px] w-[18px] accent-ink"
                  />
                  They did not request a change
                </label>
              </fieldset>
              <div>
                <label htmlFor="who" className="mb-1 block font-medium text-ink">
                  Step 3. Who did you speak to?
                </label>
                <input
                  id="who"
                  type="text"
                  value={S.who}
                  onChange={(ev) => set({ who: ev.target.value, err: "" })}
                  placeholder="Name and role, e.g. Claire Martin, accounting"
                  aria-invalid={whoBad}
                  aria-describedby="who-err"
                  className={inputCls(whoBad)}
                />
              </div>
              {errLine("who-err")}
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={`min-h-11 px-[22px] text-[14px] ${BTN_DARK}`}>
                  Record call result
                </button>
                <button type="button" onClick={cancelFlow} className={`min-h-11 px-[22px] text-[14px] ${BTN_GHOST}`}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          {reqOpen && S.mode === "reject" && (
            <form onSubmit={submitReject} noValidate className={FORM}>
              <p className="m-0 font-medium text-ink">Reject this IBAN change?</p>
              <p className="m-0 text-body">
                The IBAN on file stays CH21 …4410. Invoice F-7781 stays blocked, and the email is forwarded to IT
                security as a suspected payment-fraud attempt.
              </p>
              <div>
                <label htmlFor="rreason" className="mb-1 block font-medium text-ink">
                  Reason
                </label>
                <select
                  id="rreason"
                  value={S.rejectReason}
                  onChange={(ev) => set({ rejectReason: ev.target.value, err: "" })}
                  aria-invalid={rejBad}
                  className={inputCls(rejBad)}
                >
                  <option value="">Choose a reason</option>
                  <option value="lookalike">Sender domain is a look-alike</option>
                  <option value="denied">Supplier confirmed by phone they made no change</option>
                  <option value="unreachable">Supplier not reachable, cannot verify</option>
                  <option value="docs">No bank letter on letterhead</option>
                </select>
              </div>
              {errLine()}
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={`min-h-11 px-[22px] text-[14px] ${BTN_RED}`}>
                  Reject change &amp; report
                </button>
                <button type="button" onClick={cancelFlow} className={`min-h-11 px-[22px] text-[14px] ${BTN_GHOST}`}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          {!reqOpen && (
            <div
              role="status"
              className={`mt-4 border p-4 ${verified ? "border-review-line bg-review-bg" : "border-[#F0B7BA] bg-stop-bg"} ${FADE}`}
            >
              <p className="m-0 font-medium text-ink">
                {verified
                  ? "Verified by call-back, waiting for AP lead approval"
                  : "Change rejected and reported"}
              </p>
              <p className="mt-1 mb-0 text-body">
                {verified
                  ? "You confirmed the new IBAN with " +
                    (S.who.trim() || "the supplier") +
                    " on +41 22 318 44 10 (" +
                    NOW +
                    "). The IBAN on file stays CH21 …4410 until the AP lead approves the change (four-eyes rule). Invoice F-7781 stays blocked until then."
                  : "Recorded " +
                    NOW +
                    " by Saif K.. The IBAN on file stays CH21 …4410, invoice F-7781 stays blocked, and the email went to IT security as a suspected payment-fraud attempt. Ask the supplier for a corrected invoice."}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                <Link href={routes.invoice("inv-002")} className="lnk inline-flex min-h-9 items-center font-medium text-ink">
                  Open invoice F-7781
                </Link>
                <Link href={routes.audit} className="lnk inline-flex min-h-9 items-center font-medium text-ink">
                  See it in the audit log
                </Link>
                <button
                  type="button"
                  onClick={() => set({ req: "pending", mode: null, outcome: "", who: "", rejectReason: "" })}
                  className="lnk min-h-9 border-0 bg-transparent p-0 text-[14px] font-medium text-body underline"
                >
                  Undo
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
