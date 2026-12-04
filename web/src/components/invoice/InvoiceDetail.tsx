"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { DatasetDetail } from "@/components/dataset/DatasetDetail";
import { getInvoice } from "@/data/invoices";
import { isDocId } from "@/lib/dataset";
import { dayMonth } from "@/lib/format";
import { routes } from "@/lib/routes";
import { DecisionPanel } from "./DecisionPanel";
import { derive } from "./derive";
import { DocumentPanel } from "./DocumentPanel";
import { FieldsPanel } from "./FieldsPanel";
import { Inspector } from "./Inspector";
import { OverrideDialog } from "./OverrideDialog";
import { ChecksPanel } from "./SidePanel";
import { actions, useDetailState, type View } from "./store";
import { Keyframes, VL } from "./ui";

function parseView(v: string | null): View {
  return v === "loading" || v === "error" ? v : "normal";
}

/** Reads `?view=` (normal, loading, error). Render inside <Suspense>. */
export function InvoiceDetailFromParams({ id }: { id: string }) {
  const params = useSearchParams();
  // Real train / test invoices have their own screen: a PDF and the challenge schema, not the drawn sample.
  if (isDocId(id)) return <DatasetDetail id={id} />;
  return <InvoiceDetail id={id} view={parseView(params.get("view"))} />;
}

export function InvoiceDetail({ id, view: baseView }: { id: string; view: View }) {
  const S = useDetailState();
  const router = useRouter();
  const select = useCallback(
    (to: string) => {
      actions.select();
      router.push(routes.invoice(to));
    },
    [router],
  );

  const inv = getInvoice(id);
  if (!inv) return null;
  const view = S.viewOv && S.viewOv.base === baseView ? S.viewOv.v : baseView;
  const c = derive(inv, S, view);

  const pos = c.order.indexOf(inv.id);
  const prevId = pos > 0 ? c.order[pos - 1] : null;
  const nextId = pos < c.order.length - 1 ? c.order[pos + 1] : null;
  const source = inv.source === "Photo" ? "Phone photo" : inv.source;

  return (
    <main className="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-12 text-[14px] leading-5 text-body max-[640px]:p-4">
      <Keyframes />
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-[13px] leading-5 text-muted">
        <Link className="lnk" href={routes.inbox}>
          Inbox
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-body">
          {inv.vendor} · {inv.number}
        </span>
      </nav>

      <div className="mt-2 mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="m-0 text-[24px] leading-8 font-medium text-ink">
            <Link className={VL} href={routes.vendors}>
              {inv.vendor}
            </Link>{" "}
            <span className="font-normal text-muted">· {inv.number}</span>
          </h1>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
            <span>
              Received {dayMonth(inv.received)}, {inv.received.slice(11, 16)}
            </span>
            <span>
              {c.l.name} · {source}
            </span>
            <span className="font-mono text-[12px]">{inv.file}</span>
            <span>{inv.vid ? `Vendor ${inv.vid}` : "Not in vendor master"}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[13px] text-muted">
          <span>
            {pos + 1} of {c.order.length}
          </span>
        </div>
      </div>

      <Inspector
        doc={<DocumentPanel c={c} prevId={prevId} nextId={nextId} onSelect={select} onRetry={() => actions.retry(baseView)} />}
        fields={<FieldsPanel c={c} />}
        checks={<ChecksPanel c={c} />}
        decision={<DecisionPanel c={c} onSelect={select} />}
      />

      <OverrideDialog c={c} />
    </main>
  );
}
