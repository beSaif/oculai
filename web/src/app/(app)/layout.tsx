import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { Assistant } from "@/components/assistant/Assistant";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      {children}
      {/* The assistant reads the current URL, known only at request time. */}
      <Suspense>
        <Assistant />
      </Suspense>
    </AppShell>
  );
}
