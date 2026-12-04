import { Suspense } from "react";
import { PaymentRunScreen } from "@/components/payment-run/PaymentRunScreen";

export default function PaymentRunPage() {
  return (
    <Suspense>
      <PaymentRunScreen />
    </Suspense>
  );
}
