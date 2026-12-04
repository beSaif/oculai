import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { EvidenceScreen } from "@/components/evidence/EvidenceScreen";
import { EVIDENCE_INVOICE_ID } from "@/data/evidence";
import { INVOICES, getInvoice } from "@/data/invoices";
import { routes } from "@/lib/routes";

export function generateStaticParams() {
  return INVOICES.map((x) => ({ id: x.id }));
}

async function Evidence({ params }: { params: PageProps<"/invoices/[id]/evidence">["params"] }) {
  const { id } = await params;
  if (!getInvoice(id)) notFound();
  // The design has document evidence for one invoice (inv-008). Any other id goes to that
  // invoice's own address, so the URL never names one invoice while the page shows another.
  if (id !== EVIDENCE_INVOICE_ID) redirect(routes.evidence(EVIDENCE_INVOICE_ID));
  return <EvidenceScreen invoice={getInvoice(EVIDENCE_INVOICE_ID)!} />;
}

export default function EvidencePage({ params }: PageProps<"/invoices/[id]/evidence">) {
  return (
    <Suspense>
      <Evidence params={params} />
    </Suspense>
  );
}
