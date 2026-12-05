import { useMemo, type ReactNode } from "react";
import type { SettingsValues } from "@/data/settings";
import { docsOf, viewOf, type DocView } from "@/lib/dataset";
import { useDataset } from "@/lib/dataset-store";
import { DEFAULT_POLICY } from "@/lib/rules";
import { useT } from "@/lib/i18n";
import { PAD, type SectionProps } from "./RuleSections";
import { SELECT, Switch, fmtN, numInputClass } from "./ui";

const ROW = "border-t border-[rgba(23,23,23,0.10)] py-4";
const H3 = "mt-0 mb-0 text-[15px] leading-[22px] font-medium text-ink";

const fails = (v: DocView, key: string, labels: readonly string[]) => v.failing.some((c) => c.key === key && labels.includes(c.label));

/** How many invoices of the shown data set each rule stops. */
function useCounts() {
  const S = useDataset();
  return useMemo(() => {
    const views = docsOf(S.source).map((rec) => viewOf(rec, S.source, S.edits[rec.id], DEFAULT_POLICY));
    return {
      total: views.length,
      checksum: views.filter((v) => fails(v, "iban", ["IBAN is invalid"]) || fails(v, "reference", ["Payment reference is invalid"])).length,
      pairing: views.filter((v) => fails(v, "reference", ["QR reference missing", "Reference doesn't fit the IBAN"])).length,
      changed: views.filter((v) => fails(v, "iban", ["IBAN differs from the one on file"])).length,
    };
  }, [S.source, S.edits]);
}

function Row({ id, title, sub, count, children }: { id: string; title: string; sub: string; count?: string; children: ReactNode }) {
  return (
    <div className={`${ROW} flex items-start justify-between gap-4`}>
      <div className="min-w-0">
        <div id={id} className="font-medium text-ink">
          {title}
        </div>
        <div className="text-[13px] text-muted">{sub}</div>
        {count && <div className="num mt-1 text-[13px] text-muted">{count}</div>}
      </div>
      {children}
    </div>
  );
}

export function PaymentSection({ v, set, err }: SectionProps) {
  const t = useT();
  const n = useCounts();
  const stops = (k: number) => t("Stops {k} of {n}", { k: fmtN(k, 0), n: fmtN(n.total, 0) });

  return (
    <div className={`${PAD} flex flex-col gap-0`}>
      <h3 className={`${H3} pb-3`}>{t("QR-bill")}</h3>

      <Row id="pair-lbl" title={t("IBAN and reference must match")} sub={t("QR-IBAN needs a QR reference")} count={n.pairing ? stops(n.pairing) : undefined}>
        <button
          type="button"
          role="switch"
          aria-checked="true"
          aria-labelledby="pair-lbl"
          disabled
          title={t("Locked: the bank rejects these")}
          className="flex h-6 w-11 flex-none cursor-not-allowed justify-end rounded-lg border-0 bg-ink p-0.5"
        >
          <span className="h-5 w-5 rounded-[10px] bg-white" />
        </button>
      </Row>

      <Row id="sum-lbl" title={t("Checksums")} sub={t("IBAN and reference")} count={stops(n.checksum)}>
        <Switch on={v.payChecksums} onToggle={() => set("payChecksums", !v.payChecksums)} labelledBy="sum-lbl" />
      </Row>

      <Row id="qr-lbl" title={t("QR code ≠ printed text")} sub={t("Sign of a doctored invoice")}>
        <select
          aria-labelledby="qr-lbl"
          value={v.payQrMismatch}
          onChange={(e) => set("payQrMismatch", e.target.value as SettingsValues["payQrMismatch"])}
          className={SELECT}
        >
          <option value="trust">{t("Trust QR code")}</option>
          <option value="review">{t("Needs review")}</option>
          <option value="stop">{t("Don't pay")}</option>
        </select>
      </Row>

      <h3 className={`${H3} border-t border-[rgba(23,23,23,0.10)] pt-6 pb-3`}>{t("Bank changes")}</h3>

      <Row
        id="cool-lbl"
        title={t("Hold new IBANs")}
        sub={t("First payment waits")}
        count={t("{k} new IBANs in this set", { k: fmtN(n.changed, 0) })}
      >
        <span className="inline-flex flex-none items-center gap-1.5">
          <input
            aria-labelledby="cool-lbl"
            type="text"
            inputMode="numeric"
            value={v.payCoolDays}
            onChange={(e) => set("payCoolDays", e.target.value)}
            aria-invalid={err.payCoolDays}
            className={`${numInputClass(err.payCoolDays)} w-[56px]`}
          />
          <span className="text-body">{t("days")}</span>
        </span>
      </Row>

      <Row id="call-lbl" title={t("Phone check")} sub={t("Call the number on file")}>
        <Switch on={v.payCallback} onToggle={() => set("payCallback", !v.payCallback)} labelledBy="call-lbl" />
      </Row>

      <div className="[&>div]:pb-0">
        <Row id="ctry-lbl" title={t("Foreign IBAN")} sub={t("IBAN country ≠ vendor country")}>
          <Switch on={v.payCountry} onToggle={() => set("payCountry", !v.payCountry)} labelledBy="ctry-lbl" />
        </Row>
      </div>
    </div>
  );
}
