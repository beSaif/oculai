import { notFound } from "next/navigation";
import { Suspense } from "react";
import { InvoiceDetailFromParams } from "@/components/invoice/InvoiceDetail";
import { getInvoice, INVOICES } from "@/data/invoices";
import { findDoc } from "@/lib/dataset";

export function generateStaticParams() {
  return INVOICES.map((x) => ({ id: x.id }));
}

/** Reads the route param inside Suspense, so the app shell stays shared across invoice links. */
async function Detail({ params }: { params: PageProps<"/invoices/[id]">["params"] }) {
  const { id } = await params;
  if (!getInvoice(id) && !findDoc(id)) notFound();
  return <InvoiceDetailFromParams id={id} />;
}

export default function InvoicePage({ params }: PageProps<"/invoices/[id]">) {
  return (
    <Suspense>
      <Detail params={params} />
    </Suspense>
  );
}
