import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EvidenceScreen } from "@/components/evidence/EvidenceScreen";
import { EVIDENCE_INVOICE_ID } from "@/data/evidence";
import { INVOICES, getInvoice } from "@/data/invoices";

export function generateStaticParams() {
  return INVOICES.map((x) => ({ id: x.id }));
}

async function Evidence({ params }: { params: PageProps<"/invoices/[id]/evidence">["params"] }) {
  const { id } = await params;
  if (!getInvoice(id)) notFound();
  // The design has document evidence for one invoice (inv-008), so every invoice shows that case for now.
  return <EvidenceScreen invoice={getInvoice(EVIDENCE_INVOICE_ID)!} />;
}

export default function EvidencePage({ params }: PageProps<"/invoices/[id]/evidence">) {
  return (
    <Suspense>
      <Evidence params={params} />
    </Suspense>
  );
}
