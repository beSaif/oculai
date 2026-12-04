import { Suspense } from "react";
import { AuditScreen } from "@/components/audit/AuditScreen";

export default function AuditPage() {
  return (
    <Suspense>
      <AuditScreen />
    </Suspense>
  );
}
