import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DatasetDetail } from "@/components/dataset/DatasetDetail";
import { findDoc } from "@/lib/dataset";

/** Reads the route param inside Suspense, so the app shell stays shared across invoice links. */
async function Detail({ params }: { params: PageProps<"/invoices/[id]">["params"] }) {
  const { id } = await params;
  if (!findDoc(id)) notFound();
  return <DatasetDetail id={id} />;
}

export default function InvoicePage({ params }: PageProps<"/invoices/[id]">) {
  return (
    <Suspense>
      <Detail params={params} />
    </Suspense>
  );
}
