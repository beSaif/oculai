import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CompareScreen } from "@/components/compare/CompareScreen";
import { INVOICES } from "@/data/invoices";
import { routes } from "@/lib/routes";

export function generateStaticParams() {
  return INVOICES.map((x) => ({ id: x.id }));
}

async function Compare({ params }: { params: PageProps<"/invoices/[id]/compare">["params"] }) {
  const { id } = await params;
  // Two cases exist: the duplicate (Tipografia, inv-003) and over-the-PO (Alpenfrisch, inv-005).
  // Any other id goes to the duplicate's own address, so the URL matches the invoice on screen.
  if (id !== "inv-003" && id !== "inv-005") redirect(routes.compare("inv-003"));
  return <CompareScreen initialTab={id === "inv-005" ? "po" : "dup"} />;
}

export default function ComparePage({ params }: PageProps<"/invoices/[id]/compare">) {
  return (
    <Suspense>
      <Compare params={params} />
    </Suspense>
  );
}
