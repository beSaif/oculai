"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { useRows } from "@/lib/dataset-store";
import { ASSISTANT_WIDTH, openAssistant, useAssistantOpen } from "@/components/assistant/Assistant";
import { OscarAvatar } from "@/components/assistant/OscarAvatar";
import { CURRENT_USER } from "@/data/settings";
import { routes } from "@/lib/routes";

type NavItem = { href: string; label: string; icon: ReactNode; /** Shows the number of open invoices. */ badge?: boolean; match?: (p: string) => boolean };

const svg = (children: ReactNode) => (
  <svg
    aria-hidden="true"
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="flex-none"
  >
    {children}
  </svg>
);

const NAV: NavItem[] = [
  {
    href: routes.overview,
    label: "Overview",
    icon: svg(
      <>
        <rect x="3" y="3" width="7" height="9" rx="1" />
        <rect x="14" y="3" width="7" height="5" rx="1" />
        <rect x="14" y="12" width="7" height="9" rx="1" />
        <rect x="3" y="16" width="7" height="5" rx="1" />
      </>,
    ),
  },
  {
    href: routes.inbox,
    label: "Inbox",
    badge: true,
    match: (p) => p.startsWith("/inbox") || p.startsWith("/invoices"),
    icon: svg(
      <>
        <path d="M22 12h-6l-2 3h-4l-2-3H2" />
        <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
      </>,
    ),
  },
  {
    href: routes.payPlan,
    label: "Pay plan",
    icon: svg(
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M3 10h18" />
        <path d="M8 3v4" />
        <path d="M16 3v4" />
        <path d="M8 15h3" />
        <path d="M14 15h2" />
      </>,
    ),
  },
  {
    href: routes.vendors,
    label: "Vendors",
    icon: svg(
      <>
        <path d="M3 21h18" />
        <path d="M5 21V7l7-4 7 4v14" />
        <path d="M9 21v-6h6v6" />
      </>,
    ),
  },
  {
    href: routes.audit,
    label: "Audit log",
    icon: svg(
      <>
        <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
        <path d="M14 2v4a2 2 0 0 0 2 2h4" />
        <path d="M8 13h8" />
        <path d="M8 17h5" />
      </>,
    ),
  },
  {
    href: routes.accuracy,
    label: "Accuracy",
    icon: svg(
      <>
        <path d="M3 3v18h18" />
        <path d="M7 15l4-4 3 3 5-6" />
      </>,
    ),
  },
  {
    href: routes.settings,
    label: "Settings",
    icon: svg(
      <>
        <path d="M4 21v-7" />
        <path d="M4 10V3" />
        <path d="M12 21v-9" />
        <path d="M12 8V3" />
        <path d="M20 21v-5" />
        <path d="M20 12V3" />
        <path d="M1 14h6" />
        <path d="M9 8h6" />
        <path d="M17 16h6" />
      </>,
    ),
  },
];

/**
 * Sidebar + page frame shared by every desktop screen (see `header.sb` in the design).
 * On desktop, an open assistant takes the sidebar's place instead of adding a second
 * column, so the page keeps its width; closing it brings the sidebar back.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const chatOpen = useAssistantOpen();
  return (
    <div
      style={{ "--rail": chatOpen ? `${ASSISTANT_WIDTH}px` : "232px" } as CSSProperties}
      className="min-h-screen bg-page text-body max-[900px]:pb-16 min-[901px]:pl-(--rail)"
    >
      <header
        className={`border-b border-line bg-surface min-[901px]:fixed min-[901px]:inset-y-0 min-[901px]:left-0 min-[901px]:z-30 min-[901px]:w-[232px] min-[901px]:overflow-y-auto min-[901px]:border-r min-[901px]:border-b-0 ${
          chatOpen ? "min-[901px]:hidden" : ""
        }`}
      >
        <div className="flex flex-wrap items-center gap-0.5 px-3 py-4 min-[901px]:min-h-full min-[901px]:flex-col min-[901px]:flex-nowrap min-[901px]:items-stretch">
          <Link
            href={routes.inbox}
            className="flex min-h-10 items-center gap-2.5 px-2 pt-1 pb-1 text-[15px] font-medium whitespace-nowrap text-ink no-underline min-[901px]:pb-5"
          >
            <span aria-hidden="true" className="inline-flex size-7 flex-none items-center justify-center rounded-[7px] bg-ink">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 22h14" />
                <path d="M19.27 13.73A2.5 2.5 0 0 0 17.5 13h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1.5c0-.66-.26-1.3-.73-1.77Z" />
                <path d="M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-3-3c-1.66 0-3 1-3 3s1 2 1 3.5V13" />
              </svg>
            </span>
            Oculai
          </Link>

          <nav aria-label="Main" className="flex flex-wrap gap-0.5 min-[901px]:flex-none min-[901px]:flex-col min-[901px]:flex-nowrap">
            <span className="hidden px-3 pt-1 pb-1.5 text-xs leading-4 text-subtle min-[901px]:block">Workspace</span>
            {/* The current page is known only at request time; until then no item is marked. */}
            <Suspense fallback={<NavItems pathname={null} />}>
              <CurrentNav />
            </Suspense>
          </nav>

          <div className="flex flex-row items-center gap-2 p-2 min-[901px]:mt-auto min-[901px]:flex-col min-[901px]:items-stretch min-[901px]:px-0 min-[901px]:pt-4 min-[901px]:pb-0">
            <button
              type="button"
              onClick={openAssistant}
              aria-label="Ask Oscar"
              title="Ask Oscar (⌘K)"
              aria-keyshortcuts="Meta+K Control+K"
              className="hidden h-10 w-full items-center gap-2.5 rounded-lg border border-[rgba(23,23,23,0.12)] bg-surface pr-2 pl-1.5 text-[14px] font-medium text-ink shadow-[0_1px_2px_rgba(23,23,23,0.04)] hover:bg-hover min-[901px]:flex"
            >
              <OscarAvatar pose="hello" size={26} />
              <kbd className="mono ml-auto rounded border border-line-strong px-1 text-[11px] leading-4 font-normal text-muted">⌘K</kbd>
            </button>
            <div className="flex items-center gap-2.5 min-[901px]:mt-1 min-[901px]:border-t min-[901px]:border-line min-[901px]:px-1.5 min-[901px]:pt-3">
              <span
                role="img"
                aria-label={`Signed in as ${CURRENT_USER.name}`}
                className="flex size-8 flex-none items-center justify-center rounded-lg border border-line bg-hover text-[13px] font-medium text-ink"
              >
                {CURRENT_USER.initials}
              </span>
              <span aria-hidden="true" className="hidden min-w-0 flex-col min-[901px]:flex">
                <span className="truncate text-[13px] leading-[18px] font-medium text-ink">{CURRENT_USER.name}</span>
                <span className="truncate text-xs leading-4 text-subtle">{CURRENT_USER.title}</span>
              </span>
            </div>
          </div>
        </div>
      </header>

      {children}
    </div>
  );
}

function CurrentNav() {
  return <NavItems pathname={usePathname()} />;
}

function NavItems({ pathname }: { pathname: string | null }) {
  // Invoices of the shown data set that nobody released or blocked yet.
  const open = useRows().filter((x) => x.status === "open").length;
  return (
    <>
      {NAV.map((item) => {
        const cls =
          "flex min-h-[38px] items-center gap-2.5 rounded-lg px-3 text-sm no-underline hover:bg-hover hover:text-ink ";
        const active = pathname != null && (item.match ? item.match(pathname) : pathname.startsWith(item.href));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={
              cls +
              (active ? "bg-hover font-medium text-ink shadow-[inset_0_0_0_1px_rgba(23,23,23,0.06)]" : "text-muted")
            }
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge && (
              <span className="mono ml-auto rounded-md bg-ink px-1.5 py-px text-xs leading-4 text-white">{open}</span>
            )}
          </Link>
        );
      })}
    </>
  );
}
