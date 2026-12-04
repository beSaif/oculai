import { Suspense } from "react";
import { UploadScreen, UploadScreenFromParams } from "@/components/upload/UploadScreen";

export default function UploadPage() {
  return (
    <Suspense fallback={<UploadScreen view="normal" />}>
      <UploadScreenFromParams />
    </Suspense>
  );
}
