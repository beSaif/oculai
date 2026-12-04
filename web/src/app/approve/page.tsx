import { Suspense } from "react";
import { ApproveScreen } from "@/components/approve/ApproveScreen";

export default function ApprovePage() {
  return (
    <Suspense>
      <ApproveScreen />
    </Suspense>
  );
}
