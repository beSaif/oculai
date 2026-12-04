import Link from "next/link";
import { MULTI_PAGE } from "@/data/documents";
import { routes } from "@/lib/routes";
import { DocCard, Tag } from "./DocCard";
import { DocTypesTable } from "./DocTypesTable";

const LINE_WIDTHS = ["70%", "45%", "85%", "60%", "40%", "75%"];

export function DocumentsScreen() {
  return (
    <main className="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-16 max-[720px]:px-4">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-[820px]">
          <h1 className="m-0 text-[28px] leading-9 font-medium text-ink">Other documents</h1>
        </div>
        <Link
          href={routes.inbox}
          className="btn-s box-border inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[rgba(23,23,23,0.16)] bg-white px-4 text-sm font-medium text-ink no-underline"
        >
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m15 18-6-6 6-6" />
          </svg>
          Back to inbox
        </Link>
      </div>

      <DocTypesTable />

      <div className="grid grid-cols-[repeat(auto-fill,minmax(380px,1fr))] gap-4">
        <DocCard
          tag="Credit note"
          tone="pay"
          conf="0.98"
          vendor="Alpenfrisch GmbH"
          sub="Gutschrift GS-2026-0091 · example of what arrives after the request"
          amount="−CHF 540.00"
          does="Reads it as negative, finds the invoice it refers to, and nets the two. The pair is paid as one amount."
          outcome="Invoice 2026-3307 turns to Pay at CHF 3'000.00"
          link={{ href: routes.compare("inv-005"), label: "See the PO gap" }}
        >
          <div className="num grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 rounded-lg bg-page px-3 py-2.5 text-[13px]">
            <span>Invoice 2026-3307</span>
            <span className="text-right">3&apos;540.00</span>
            <span>Credit note GS-2026-0091</span>
            <span className="text-right text-pay">−540.00</span>
            <span className="font-medium">To pay, matches PO-88054</span>
            <span className="text-right font-medium">3&apos;000.00</span>
          </div>
        </DocCard>

        <DocCard
          tag="Payment reminder"
          tone="review"
          conf="0.97"
          vendor="Tipografia Ticino Sagl"
          sub="Secondo sollecito for FT 2026/118"
          amount="CHF 980.00"
          does="A reminder is never paid. It is matched to the original invoice; if that was paid, a reply with the payment reference is drafted."
          outcome="Matched to payment P-55120 of 12 Nov"
          link={{ href: routes.compare("inv-003"), label: "Compare" }}
        >
          <div className="rounded-lg bg-page px-3 py-2.5 font-[family-name:'Palatino_Linotype',Palatino,Georgia,serif] text-[13px] leading-[19px] text-[#1f1b16]">
            &quot;Secondo sollecito: la fattura FT 2026/118 del 03.11.2026 risulta ancora aperta…&quot;
          </div>
        </DocCard>

        <DocCard
          tag="Partial invoice"
          tone="neutral"
          conf="0.95"
          vendor="Müller Elektro AG"
          sub="Teilrechnung 1 von 2 · RE-2026-0398"
          amount="CHF 6'000.00"
          does="Checks the part against what is left on the PO, not the full PO amount, and keeps the remainder open for the final invoice."
          outcome="Within PO-88001, CHF 6'000.00 left"
        >
          <div className="flex flex-col gap-1.5 text-xs text-muted">
            <div className="flex h-2 overflow-hidden rounded bg-hover">
              <span className="w-1/2 bg-ink" />
            </div>
            <span>PO-88001, CHF 12&apos;000.00: this invoice 6&apos;000.00 · still open for the final invoice 6&apos;000.00</span>
          </div>
        </DocCard>

        <DocCard
          tag="Multi-page invoice"
          tone="neutral"
          conf="0.99"
          vendor="Swisscom (Schweiz) AG"
          sub="7310-2211-48 · 4 pages"
          amount="CHF 1'289.40"
          does="Reads every page, takes the total from page 1 and the IBAN and reference from the QR-bill on page 4. Call details are archived, not extracted."
          outcome="Fields found on pages 1 and 4"
          link={{ href: routes.invoice("inv-006"), label: "Open in viewer" }}
        >
          <div className="flex gap-2">
            {MULTI_PAGE.map((p) => (
              <div key={p.label} className="flex min-w-[72px] flex-[1_1_0] flex-col gap-1">
                <div className="box-border flex h-24 flex-col gap-1 rounded-[3px] border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-2">
                  {LINE_WIDTHS.map((w, i) => (
                    <span
                      key={i}
                      className={`block h-1 rounded-[1px] ${p.highlight.includes(i) ? "bg-[#fde68a]" : "bg-[rgba(31,27,22,0.14)]"}`}
                      style={{ width: w }}
                    />
                  ))}
                </div>
                <span className="text-xs font-medium text-ink">{p.label}</span>
                <span className="text-[11px] leading-[14px] text-muted">{p.note}</span>
              </div>
            ))}
          </div>
        </DocCard>

        <DocCard
          tag="Not an invoice"
          tone="neutral"
          conf="0.96"
          vendor="Bürobedarf Meier AG"
          sub="Lieferschein LS-5521 (delivery note)"
          amount="—"
          does="Delivery notes, order confirmations and receipts are kept but never paid. If they belong to an invoice, they are attached to it as evidence of delivery."
          outcome="Proves delivery for invoice 4471"
        >
          <div className="flex flex-wrap gap-1.5">
            <Tag tone="neutral">No amount to pay</Tag>
            <Tag tone="neutral">Attached to invoice 4471</Tag>
          </div>
        </DocCard>
      </div>
    </main>
  );
}
