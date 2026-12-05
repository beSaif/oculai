import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { Assistant } from "@/components/assistant/Assistant";
import { Intro } from "@/components/demo/Intro";
import { Tour } from "@/components/demo/Tour";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      {children}
      {/* The assistant reads the current URL, known only at request time. */}
      <Suspense>
        <Assistant />
      </Suspense>
      <Suspense>
        <Tour />
      </Suspense>
      {/* The opening film, shown over the Inbox when the URL carries ?intro. */}
      <Suspense>
        <Intro />
      </Suspense>
    </AppShell>
  );
}
