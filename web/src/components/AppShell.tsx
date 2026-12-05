"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { useRows } from "@/lib/dataset-store";
import { ASSISTANT_WIDTH, openAssistant, useAssistantOpen } from "@/components/assistant/Assistant";
import { OscarAvatar } from "@/components/assistant/OscarAvatar";
import { CURRENT_USER } from "@/data/settings";
import { routes } from "@/lib/routes";
import { LOCALE_NAME, LOCALE_SHORT, LOCALES, setLocale, useHtmlLang, useLocale, useT } from "@/lib/i18n";

const GROUPS = [
  { id: "work", label: "Work" },
  { id: "records", label: "Records" },
  { id: "system", label: "System" },
] as const;

type NavItem = {
  href: string;
  label: string;
  icon: ReactNode;
  group: (typeof GROUPS)[number]["id"];
  /** Shows the number of open invoices. */
  badge?: boolean;
  match?: (p: string) => boolean;
};

/** Room the desktop sidebar takes: a 232px card inset 12px from the page edges. */
const SIDEBAR_WIDTH = 256;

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
    group: "work",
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
    label: "Inbox|nav",
    group: "work",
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
    group: "work",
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
    group: "records",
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
    group: "records",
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
    group: "system",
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
    group: "system",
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

const LOGO = (
  <span aria-hidden="true" className="inline-flex size-7 flex-none items-center justify-center rounded-[7px] bg-ink">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 22h14" />
      <path d="M19.27 13.73A2.5 2.5 0 0 0 17.5 13h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1.5c0-.66-.26-1.3-.73-1.77Z" />
      <path d="M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-3-3c-1.66 0-3 1-3 3s1 2 1 3.5V13" />
    </svg>
  </span>
);

const isActive = (item: NavItem, pathname: string | null) =>
  pathname != null && (item.match ? item.match(pathname) : pathname.startsWith(item.href));

/** Invoices of the shown data set that nobody released or blocked yet. */
const useOpenCount = () => useRows().filter((x) => x.status === "open").length;

/**
 * Page frame shared by every screen. On desktop the sidebar is a card floating on the
 * page background; an open assistant card floats in its place instead of adding a second column,
 * so the page keeps its width. Below 901px a top bar replaces it.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const chatOpen = useAssistantOpen();
  useHtmlLang();
  return (
    <div
      style={{ "--rail": `${chatOpen ? ASSISTANT_WIDTH + 24 : SIDEBAR_WIDTH}px` } as CSSProperties}
      className="min-h-screen bg-page text-body max-[900px]:pb-16 min-[901px]:pl-(--rail)"
    >
      {!chatOpen && <Sidebar />}
      <MobileBar />
      {children}
    </div>
  );
}

/** The current page is known only at request time; until then no item is marked. */
function WithPath({ render }: { render: (pathname: string | null) => ReactNode }) {
  return (
    <Suspense fallback={render(null)}>
      <PathReader render={render} />
    </Suspense>
  );
}
function PathReader({ render }: { render: (pathname: string | null) => ReactNode }) {
  return render(usePathname());
}

function Sidebar() {
  const t = useT();
  return (
    <aside
      aria-label={t("Sidebar")}
      className="fixed top-3 bottom-3 left-3 z-30 hidden w-[232px] flex-col overflow-y-auto rounded-2xl border border-line bg-surface p-3 shadow-[0_1px_2px_rgba(23,23,23,0.04),0_12px_32px_-16px_rgba(23,23,23,0.16)] min-[901px]:flex"
    >
      <Link href={routes.inbox} className="flex h-10 items-center gap-2.5 px-1.5 text-[15px] font-medium text-ink no-underline">
        {LOGO}
        Oculai
      </Link>

      <nav aria-label={t("Main")} className="mt-5 flex flex-col gap-5">
        <WithPath render={(p) => <GroupedNav pathname={p} />} />
      </nav>

      <button
        type="button"
        onClick={openAssistant}
        aria-keyshortcuts="Meta+K Control+K"
        className="mt-auto mb-2 flex w-full items-center gap-3 rounded-xl border-0 bg-hover p-3 text-left hover:bg-[#ececee]"
      >
        <OscarAvatar pose="hello" size={40} />
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-1.5 text-[14px] leading-5 font-medium text-ink">
            {t("Ask Oscar|sidebar")}
            <kbd className="mono rounded border border-line-strong bg-surface px-1 text-[11px] leading-4 font-normal text-muted">⌘K</kbd>
          </span>
          <span className="text-xs leading-4 text-subtle">{t("About any invoice")}</span>
        </span>
      </button>

      <LanguageSwitch className="mb-2" />

      <Link href={routes.settings} className="flex items-center gap-2.5 rounded-xl px-1.5 py-2 no-underline hover:bg-hover">
        <span
          role="img"
          aria-label={t("Signed in as {name}", { name: CURRENT_USER.name })}
          className="flex size-8 flex-none items-center justify-center rounded-full bg-ink text-[12px] font-medium text-white"
        >
          {CURRENT_USER.initials}
        </span>
        <span aria-hidden="true" className="flex min-w-0 flex-col">
          <span className="truncate text-[13px] leading-[18px] font-medium text-ink">{CURRENT_USER.name}</span>
          <span className="truncate text-xs leading-4 text-subtle">{t(CURRENT_USER.title)}</span>
        </span>
      </Link>
    </aside>
  );
}

function GroupedNav({ pathname }: { pathname: string | null }) {
  const open = useOpenCount();
  const t = useT();
  return GROUPS.map((g) => (
    <div key={g.id} className="flex flex-col gap-1">
      <span className="px-3.5 pb-0.5 text-[11px] leading-4 font-medium tracking-[0.06em] text-subtle uppercase">{t(g.label)}</span>
      {NAV.filter((i) => i.group === g.id).map((item) => {
        const active = isActive(item, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`flex h-9 items-center gap-2.5 rounded-full px-3.5 text-sm no-underline ${
              active ? "bg-ink font-medium text-white" : "text-muted hover:bg-hover hover:text-ink"
            }`}
          >
            {item.icon}
            <span>{t(item.label)}</span>
            {item.badge && (
              <span className={`mono ml-auto rounded-full px-1.5 py-px text-xs leading-4 ${active ? "bg-white text-ink" : "bg-hover text-ink"}`}>
                {open}
              </span>
            )}
          </Link>
        );
      })}
    </div>
  ));
}

/** Narrow screens: logo, the nav as a wrapping row, and who is signed in. */
function MobileBar() {
  const t = useT();
  return (
    <header className="border-b border-line bg-surface min-[901px]:hidden">
      <div className="flex flex-wrap items-center gap-0.5 px-3 py-4">
        <Link href={routes.inbox} className="flex min-h-10 items-center gap-2.5 px-2 py-1 text-[15px] font-medium whitespace-nowrap text-ink no-underline">
          {LOGO}
          Oculai
        </Link>
        <nav aria-label={t("Main")} className="flex flex-wrap gap-0.5">
          <WithPath render={(p) => <FlatNav pathname={p} />} />
        </nav>
        <LanguageSwitch className="ml-auto" />
        <span
          role="img"
          aria-label={t("Signed in as {name}", { name: CURRENT_USER.name })}
          className="m-2 flex size-8 flex-none items-center justify-center rounded-lg border border-line bg-hover text-[13px] font-medium text-ink"
        >
          {CURRENT_USER.initials}
        </span>
      </div>
    </header>
  );
}

function FlatNav({ pathname }: { pathname: string | null }) {
  const open = useOpenCount();
  const t = useT();
  return NAV.map((item) => {
    const active = isActive(item, pathname);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={`flex min-h-[38px] items-center gap-2.5 rounded-lg px-3 text-sm no-underline hover:bg-hover hover:text-ink ${
          active ? "bg-hover font-medium text-ink shadow-[inset_0_0_0_1px_rgba(23,23,23,0.06)]" : "text-muted"
        }`}
      >
        {item.icon}
        <span>{t(item.label)}</span>
        {item.badge && <span className="mono ml-auto rounded-md bg-ink px-1.5 py-px text-xs leading-4 text-white">{open}</span>}
      </Link>
    );
  });
}

/** EN · DE · FR: the interface language, applied at once and remembered in this browser. */
function LanguageSwitch({ className = "" }: { className?: string }) {
  const locale = useLocale();
  const t = useT();
  return (
    <div role="group" aria-label={t("Language")} className={`flex gap-0.5 rounded-full bg-hover p-0.5 ${className}`}>
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          title={LOCALE_NAME[l]}
          aria-label={LOCALE_NAME[l]}
          aria-pressed={locale === l}
          onClick={() => setLocale(l)}
          className={`mono h-7 flex-1 rounded-full border-0 px-2.5 text-xs ${
            locale === l ? "bg-surface font-medium text-ink shadow-[0_1px_2px_rgba(23,23,23,0.08)]" : "bg-transparent text-muted hover:text-ink"
          }`}
        >
          {LOCALE_SHORT[l]}
        </button>
      ))}
    </div>
  );
}
