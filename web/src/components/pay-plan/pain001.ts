import { isQrIban, type DocView } from "@/lib/dataset";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function paymentChannel(v: DocView): string {
  const iban = v.flat.iban ?? "";
  const ref = (v.flat.reference ?? "").replace(/\s/g, "").toUpperCase();
  if (iban && isQrIban(iban) && /^\d{27}$/.test(ref)) return "QR-IBAN + QRR";
  if (ref.startsWith("RF")) return "IBAN + RF";
  if (iban) return "Standard IBAN";
  return "No IBAN";
}

/**
 * Generates an ISO 20022 pain.001.001.09 XML credit-transfer batch from approved Pay invoices.
 */
export function generatePain001Xml(
  items: ReadonlyArray<{ v: DocView; total: number; cur: "CHF" | "EUR" }>,
  debtorName = "Elsinore Research AG",
  debtorIban = "CH9300762011623852957",
): string {
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const msgId = `AOCUL-${now.replace(/[^0-9]/g, "").slice(0, 14)}`;
  const ctrlSum = items.reduce((s, x) => s + x.total, 0).toFixed(2);
  const txs = items
    .map((x, idx) => {
      const f = x.v.flat;
      const iban = (f.iban ?? "").replace(/\s/g, "");
      const ref = (f.reference ?? "").replace(/\s/g, "");
      const isQrr = /^\d{27}$/.test(ref);
      const rmt = ref
        ? `<RmtInf><Strd><CdtrRefInf><Tp><CdOrPrtry><Prtry>${isQrr ? "QRR" : "SCOR"}</Prtry></CdOrPrtry></Tp><Ref>${esc(ref)}</Ref></CdtrRefInf></Strd></RmtInf>`
        : `<RmtInf><Ustrd>${esc(`Invoice ${f.number ?? x.v.rec.id}`)}</Ustrd></RmtInf>`;
      return `      <CdtTrfTxInf>
        <PmtId><EndToEndId>${esc(f.number ?? x.v.rec.id)}-${idx + 1}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="${x.cur}">${x.total.toFixed(2)}</InstdAmt></Amt>
        <Cdtr><Nm>${esc((f.name ?? "Unknown").slice(0, 70))}</Nm></Cdtr>
        <CdtrAcct><Id><IBAN>${esc(iban)}</IBAN></Id></CdtrAcct>
        ${rmt}
      </CdtTrfTxInf>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>${msgId}</MsgId>
      <CreDtTm>${now}</CreDtTm>
      <NbOfTxs>${items.length}</NbOfTxs>
      <CtrlSum>${ctrlSum}</CtrlSum>
      <InitgPty><Nm>${esc(debtorName)}</Nm></InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${msgId}-BATCH1</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <ReqdExctnDt><Dt>${now.slice(0, 10)}</Dt></ReqdExctnDt>
      <Dbtr><Nm>${esc(debtorName)}</Nm></Dbtr>
      <DbtrAcct><Id><IBAN>${esc(debtorIban.replace(/\s/g, ""))}</IBAN></Id></DbtrAcct>
${txs}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>
`;
}
