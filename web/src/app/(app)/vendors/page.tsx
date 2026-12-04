import { Suspense } from "react";
import { VendorsScreen } from "@/components/vendors/VendorsScreen";

export default function VendorsPage() {
  return (
    <Suspense>
      <VendorsScreen />
    </Suspense>
  );
}
