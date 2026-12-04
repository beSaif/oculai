import { Suspense } from "react";
import { CompareScreen } from "@/components/compare/CompareScreen";
import { INVOICES } from "@/data/invoices";

export function generateStaticParams() {
  return INVOICES.map((x) => ({ id: x.id }));
}

async function Compare({ params }: { params: PageProps<"/invoices/[id]/compare">["params"] }) {
  const { id } = await params;
  // The over-the-PO case is Alpenfrisch (inv-005); every other invoice opens on the duplicate case.
  return <CompareScreen initialTab={id === "inv-005" ? "po" : "dup"} />;
}

export default function ComparePage({ params }: PageProps<"/invoices/[id]/compare">) {
  return (
    <Suspense>
      <Compare params={params} />
    </Suspense>
  );
}
