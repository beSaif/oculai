import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DatasetDetail } from "@/components/dataset/DatasetDetail";
import { findDoc } from "@/lib/dataset";
import { readUpload } from "@/lib/uploads-server";

/** Reads the route param inside Suspense, so the app shell stays shared across invoice links. */
async function Detail({ params }: { params: PageProps<"/invoices/[id]">["params"] }) {
  const { id } = await params;
  // An uploaded invoice is stored on this machine; the browser loads it into the store.
  const upload = findDoc(id) ? null : await readUpload(id);
  if (!findDoc(id) && !upload) notFound();
  return <DatasetDetail id={id} upload={upload} />;
}

export default function InvoicePage({ params }: PageProps<"/invoices/[id]">) {
  return (
    <Suspense>
      <Detail params={params} />
    </Suspense>
  );
}
