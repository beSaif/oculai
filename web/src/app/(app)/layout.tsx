import { AppShell } from "@/components/AppShell";
import { Assistant } from "@/components/assistant/Assistant";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      {children}
      <Assistant />
    </AppShell>
  );
}
