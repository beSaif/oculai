import { Suspense } from "react";
import { OverviewLoading } from "@/components/overview/OverviewLoading";
import { OverviewScreen } from "@/components/overview/OverviewScreen";

export default function OverviewPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto box-border flex max-w-[1520px] flex-col gap-6 px-8 pt-6 pb-12 max-[960px]:p-4">
          <OverviewLoading />
        </main>
      }
    >
      <OverviewScreen />
    </Suspense>
  );
}
