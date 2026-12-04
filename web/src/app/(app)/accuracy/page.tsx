import { Suspense } from "react";
import { AccuracyScreen } from "@/components/accuracy/AccuracyScreen";

export default function AccuracyPage() {
  return (
    <Suspense>
      <AccuracyScreen />
    </Suspense>
  );
}
