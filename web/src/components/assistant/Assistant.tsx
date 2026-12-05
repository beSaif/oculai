"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { findDoc } from "@/lib/dataset";
import { useT, type T } from "@/lib/i18n";
import { routes } from "@/lib/routes";
import { chat, setToolEnv, useChat, type Item } from "./chat";
import { OscarAvatar, oscarPose } from "./OscarAvatar";
import { currentScreen, screenLabel, subscribeScreen } from "./screen";
import type { InvoiceRow, Proposal } from "./tools";

/**
 * The assistant. On desktop the panel takes the sidebar's place on the left edge, so it
 * costs no extra width; on narrow screens it slides over the page from the right. It
 * never covers the app with a backdrop, because the assistant works on what is on
 * screen and the user needs to see it happen.
 */

/** Width of the panel when it replaces the sidebar (the page frame reads it too). */
export const ASSISTANT_WIDTH = 340;
const OPEN_KEY = "assistant-open";

const ICON_BTN = "inline-flex size-8 items-center justify-center rounded-lg border-0 bg-transparent text-muted hover:bg-hover hover:text-ink";
/** Oscar's mark: the stamp from the sidebar logo. */
export function OscarMark({ size }: { size: number }) {
  const icon = Math.round(size * 0.57);
  return (
    <span aria-hidden="true" style={{ width: size, height: size }} className="inline-flex flex-none items-center justify-center rounded-full bg-ink">
      <svg width={icon} height={icon} viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 22h14" />
        <path d="M19.27 13.73A2.5 2.5 0 0 0 17.5 13h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1.5c0-.66-.26-1.3-.73-1.77Z" />
        <path d="M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-3-3c-1.66 0-3 1-3 3s1 2 1 3.5V13" />
      </svg>
    </span>
  );
}

const RISE = "animate-[as-rise_200ms_cubic-bezier(0.22,1,0.36,1)_both] motion-reduce:animate-none";

function Icon({ size = 16, children }: { size?: number; children: ReactNode }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="flex-none">
      {children}
    </svg>
  );
}

/* ---------- open state: remembered for the session, read after hydration ---------- */

const openListeners = new Set<() => void>();
let openState = false;
function setOpen(v: boolean) {
  openState = v;
  try {
    sessionStorage.setItem(OPEN_KEY, v ? "1" : "0");
  } catch {
    /* private mode */
  }
  openListeners.forEach((l) => l());
}
/** Opens the assistant panel, for launchers outside this component (the sidebar). */
export const openAssistant = () => setOpen(true);

/** Whether the assistant panel is open, for the page frame that hands it the sidebar's place. */
export const useAssistantOpen = () =>
  useSyncExternalStore(
    (l) => {
      openListeners.add(l);
      return () => openListeners.delete(l);
    },
    () => openState,
    () => false,
  );

/* ---------- text ---------- */

/** **bold**, `code` and invoice ids as links. Everything else is plain text. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|\bdoc-[0-9a-f]{12}\b)/g).map((part, i) => {
    if (/^\*\*.+\*\*$/.test(part)) return <strong key={i} className="font-medium text-ink">{part.slice(2, -2)}</strong>;
    if (/^`.+`$/.test(part)) return <code key={i} className="mono rounded bg-hover px-1 text-[12px]">{part.slice(1, -1)}</code>;
    if (/^doc-[0-9a-f]{12}$/.test(part) && findDoc(part))
      return (
        <Link key={i} href={routes.invoice(part)} className="mono text-[12px] text-ink underline decoration-[rgba(23,23,23,0.25)] underline-offset-[3px] hover:decoration-ink">
          {part}
        </Link>
      );
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function Prose({ text }: { text: string }) {
  // A run of list lines is a list, anything else a paragraph; a blank line separates them.
  const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+/;
  const blocks: { list: boolean; lines: string[] }[] = [];
  let fresh = true;
  for (const line of text.split("\n")) {
    if (!line.trim()) {
      fresh = true;
      continue;
    }
    const list = BULLET.test(line);
    const last = blocks[blocks.length - 1];
    if (!fresh && last && last.list === list) last.lines.push(line);
    else blocks.push({ list, lines: [line] });
    fresh = false;
  }
  return (
    <div className="flex flex-col gap-2 text-[14px] leading-[22px] text-body">
      {blocks.map(({ list, lines }, i) => {
        if (list)
          return (
            <ul key={i} className="m-0 flex list-none flex-col gap-1 p-0">
              {lines.map((l, j) => (
                <li key={j} className="relative pl-4 before:absolute before:top-[10px] before:left-[3px] before:size-1 before:rounded-full before:bg-subtle">
                  {inline(l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ""))}
                </li>
              ))}
            </ul>
          );
        return (
          <p key={i} className="m-0 whitespace-pre-wrap">
            {inline(lines.join("\n").replace(/^#+\s+/, ""))}
          </p>
        );
      })}
    </div>
  );
}

/* ---------- cards ---------- */

const TONE = { pay: "text-pay", stop: "text-stop", review: "text-review" } as const;

function ProposalCard({ item }: { item: Extract<Item, { kind: "proposal" }> }) {
  const t = useT();
  const p: Proposal = item.proposal;
  const pending = item.state === "pending";
  return (
    <section aria-label={p.title} className={`${RISE} rounded-lg border border-[rgba(23,23,23,0.16)] bg-surface`}>
      <div className="px-4 pt-3.5 pb-3">
        <div className="text-[12px] leading-4 text-subtle">{pending ? t("Needs your approval") : t("Proposed action")}</div>
        <h3 className="m-0 mt-0.5 text-[15px] leading-6 font-medium text-ink">{p.title}</h3>
        <dl className="m-0 mt-2 flex flex-col gap-1.5 text-[13px] leading-5">
          {p.rows.map((r, i) => (
            <div key={i} className="flex justify-between gap-4">
              <dt className="flex-none text-muted">{r.k}</dt>
              <dd className={`num m-0 min-w-0 text-right ${r.tone ? `${TONE[r.tone]} font-medium` : "text-ink"}`}>{r.v}</dd>
            </div>
          ))}
        </dl>
        {p.notes.length > 0 && (
          <ul className="m-0 mt-2.5 flex list-none flex-col gap-1 border-t border-line p-0 pt-2.5 text-[13px] leading-5 text-body">
            {p.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        )}
        {item.err && (
          <div role="alert" className="mt-2 text-[13px] leading-5 text-stop">
            {item.err}
          </div>
        )}
      </div>
      {pending ? (
        <div className="flex gap-2 border-t border-line px-4 py-3">
          <button
            type="button"
            onClick={() => chat.approve()}
            className={`inline-flex min-h-9 flex-1 items-center justify-center rounded-lg border px-4 text-[13px] font-medium text-white ${
              p.danger ? "border-[#b42318] bg-[#b42318] hover:border-[#912018] hover:bg-[#912018]" : "border-ink bg-ink hover:bg-[#2a2a2a]"
            }`}
          >
            {p.cta}
          </button>
          <button type="button" onClick={() => chat.decline()} className="btn-s inline-flex min-h-9 items-center rounded-lg border border-line-strong bg-surface px-4 text-[13px] font-medium text-body">
            {t("Cancel")}
          </button>
        </div>
      ) : (
        <div role="status" className={`border-t border-line px-4 py-2.5 text-[13px] leading-5 ${item.state === "approved" ? "text-pay" : item.state === "failed" ? "text-stop" : "text-muted"}`}>
          {item.state === "approved" ? t("Approved by you") : item.state === "failed" ? t("Not applied") : t("Cancelled, nothing changed")}
        </div>
      )}
    </section>
  );
}

const REC = { pay: ["Pay", "text-pay"], not_pay: ["Don’t pay", "text-stop"] } as const;
const STATUS_WORD: Record<string, string> = { released: "Released", blocked: "Blocked", open: "Open" };

/** Invoices a search found: the facts as the app has them, each row opens the invoice. */
function InvoiceList({ rows }: { rows: InvoiceRow[] }) {
  const t = useT();
  return (
    <ul aria-label={t("Invoices found")} className={`${RISE} m-0 flex list-none flex-col rounded-lg border border-[rgba(23,23,23,0.16)] bg-surface p-0`}>
      {rows.map((r, i) => (
        <li key={r.id} className={i ? "border-t border-line" : ""}>
          <Link href={routes.invoice(r.id)} className="row flex flex-col gap-0.5 px-3.5 py-2.5 text-[13px] leading-5 no-underline">
            <span className="flex justify-between gap-3">
              <span className="min-w-0 truncate font-medium text-ink">{r.vendor}</span>
              <span className="num flex-none text-ink">{r.amount}</span>
            </span>
            <span className="flex justify-between gap-3 text-muted">
              <span className="min-w-0 truncate">
                <span className={r.status === "open" ? REC[r.rec][1] : ""}>{r.status === "open" ? t(REC[r.rec][0]) : t(STATUS_WORD[r.status] ?? r.status.replace(/_/g, " "))}</span>
                {r.status === "open" && r.rec !== "pay" ? ` · ${r.issue}` : ""}
              </span>
              <span className="flex-none">{t(r.due)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Ask({ item }: { item: Extract<Item, { kind: "ask" }> }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="text-[14px] leading-[22px] text-body">{item.question}</div>
      {item.answer == null && item.options.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {item.options.map((o) => (
            <button key={o} type="button" onClick={() => chat.send(o)} className="btn-s inline-flex min-h-8 items-center rounded-lg border border-line-strong bg-surface px-3 text-left text-[13px] font-medium text-ink">
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Row({ item }: { item: Item }) {
  switch (item.kind) {
    case "user":
      return <div className="max-w-[88%] self-end rounded-lg bg-hover px-3 py-2 text-[14px] leading-[22px] whitespace-pre-wrap text-ink">{item.text}</div>;
    case "assistant":
      return <Prose text={item.text} />;
    case "step":
      return (
        <div className={`flex items-start gap-2 text-[13px] leading-5 ${item.ok ? "text-muted" : "text-review"}`}>
          <span className="mt-0.5 inline-flex flex-none">
            {item.running ? (
              <span className="m-1 size-2 animate-pulse rounded-full bg-subtle motion-reduce:animate-none" />
            ) : item.ok ? (
              <Icon>
                <path d="M20 6 9 17l-5-5" />
              </Icon>
            ) : (
              <Icon>
                <path d="M12 8v5" />
                <path d="M12 16.5h.01" />
                <circle cx="12" cy="12" r="9" />
              </Icon>
            )}
          </span>
          <span>{item.label}</span>
        </div>
      );
    case "list":
      return <InvoiceList rows={item.rows} />;
    case "proposal":
      return <ProposalCard item={item} />;
    case "ask":
      return (
        <>
          <Ask item={item} />
          {item.answer != null && <div className="max-w-[88%] self-end rounded-lg bg-hover px-3 py-2 text-[14px] leading-[22px] text-ink">{item.answer}</div>}
        </>
      );
    case "error":
      return (
        <div role="alert" className="rounded-lg border border-stop-line bg-stop-bg px-3 py-2 text-[13px] leading-5 text-stop">
          {item.text}
        </div>
      );
  }
}

/* ---------- starters ---------- */

/** Suggestion chips, in English; shown and sent in the interface language. */
function starters(path: string): string[] {
  if (/^\/invoices\/[^/]+$/.test(path)) return ["Should I pay this?", "Which checks fail?", "Where is the IBAN on the page?"];
  if (path.startsWith("/inbox")) return ["What is open?", "Show the Don’t pay invoices", "Release everything that is ready"];
  return ["What is open?", "Which invoices did the model get wrong?", "Open the audit log"];
}

/* ---------- the panel ---------- */

export function Assistant() {
  const t: T = useT();
  const open = useAssistantOpen();
  const S = useChat();
  const router = useRouter();
  const pathname = usePathname();
  // Re-render when a screen registers, so the "Sees" line is current.
  useSyncExternalStore(subscribeScreen, currentScreen, () => null);

  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setToolEnv({ push: (href) => router.push(href) });
  }, [router]);

  // Restore the open state of this session, after hydration.
  useEffect(() => {
    try {
      if (sessionStorage.getItem(OPEN_KEY) === "1") setOpen(true);
    } catch {
      /* private mode */
    }
  }, []);

  // ⌘K / Ctrl+K opens and closes the panel from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!openState);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  // Follow the conversation.
  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [S.items, S.busy]);

  const send = (text: string) => {
    chat.send(text);
    setDraft("");
    input.current?.focus();
  };

  const canType = !S.busy || S.waiting !== null;
  const thinking = S.busy && !S.waiting && !S.items.some((x) => (x.kind === "assistant" && x.streaming) || (x.kind === "step" && x.running));
  const sees = screenLabel(pathname);
  const pose = oscarPose(S, thinking);

  return (
    <>
      <style>{`@keyframes as-rise{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}@keyframes as-in{from{opacity:0;transform:translateX(12px)}to{opacity:1;transform:none}}@keyframes as-in-l{from{opacity:0;transform:translateX(-12px)}to{opacity:1;transform:none}}`}</style>

      {/* The launcher on narrow screens: a small pill in the corner, in the page's bottom padding. On wide screens it is in the sidebar, so it never covers the page. */}
      {!open && (
        <button
          type="button"
          data-assistant
          onClick={() => setOpen(true)}
          aria-label={t("Ask Oscar")}
          title={`${t("Ask Oscar")} (⌘K)`}
          aria-keyshortcuts="Meta+K Control+K"
          className={`${RISE} fixed right-4 bottom-4 z-40 inline-flex min-[901px]:hidden h-10 items-center gap-2 rounded-full border border-[rgba(23,23,23,0.12)] bg-surface py-0 pr-3 pl-1.5 text-[14px] font-medium text-ink shadow-[0_2px_10px_rgba(23,23,23,0.10)] transition-[transform,box-shadow] duration-150 hover:shadow-[0_4px_14px_rgba(23,23,23,0.14)] active:scale-[0.97] motion-reduce:transition-none`}
        >
          <OscarAvatar pose="hello" size={28} />
          {t("Ask Oscar")}
          <kbd className="mono rounded border border-line-strong px-1 text-[11px] leading-4 font-normal text-muted max-[640px]:hidden">⌘K</kbd>
        </button>
      )}

      {open && (
        <aside
          data-assistant
          aria-label="Oscar"
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
          }}
          style={{ "--as-w": `${ASSISTANT_WIDTH}px` } as CSSProperties}
          className="fixed inset-y-0 right-0 z-40 flex w-[400px] max-w-full animate-[as-in_220ms_cubic-bezier(0.22,1,0.36,1)_both] flex-col border-l border-[rgba(23,23,23,0.10)] bg-surface shadow-[-12px_0_32px_rgba(23,23,23,0.10)] motion-reduce:animate-none max-[640px]:w-full min-[901px]:right-auto min-[901px]:left-0 min-[901px]:w-(--as-w) min-[901px]:animate-[as-in-l_220ms_cubic-bezier(0.22,1,0.36,1)_both] min-[901px]:border-r min-[901px]:border-l-0 min-[901px]:shadow-none"
        >
          <header className="flex flex-none items-center gap-2 border-b border-line py-3 pr-3 pl-4">
            <OscarAvatar pose={pose} size={40} />
            <div className="min-w-0 flex-1">
              <h2 className="m-0 text-[15px] leading-6 font-medium text-ink">Oscar</h2>
              {S.meta?.live && (
                <div className="flex items-center gap-1.5 text-[12px] leading-4 text-muted">
                  <span aria-hidden="true" className="size-1.5 flex-none rounded-full bg-live" />
                  <span className="truncate">{`${S.meta.model} · on-prem`}</span>
                </div>
              )}
            </div>
            {S.items.length > 0 && (
              <button type="button" onClick={() => chat.reset()} className={ICON_BTN} aria-label={t("New chat")} title={t("New chat")}>
                <Icon>
                  <path d="M12 5v14" />
                  <path d="M5 12h14" />
                </Icon>
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} className={ICON_BTN} aria-label={t("Close Oscar")} title={`${t("Close")} (Esc)`}>
              <Icon>
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </Icon>
            </button>
          </header>

          <div ref={log} role="log" aria-live="polite" aria-label={t("Conversation")} className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-5 py-4">
            {S.items.length === 0 ? (
              <div className="flex flex-1 flex-col gap-4">
                <p className="m-0 text-[14px] leading-[22px] text-body">
                  {t(
                    "Ask about an invoice, the queue or this page. I can look things up, show you where they are, and prepare a release, a block, a reopen or a correction for you to approve.",
                  )}
                </p>
                {/* The starters sit at the bottom, next to the input. */}
                <div className="mt-auto flex flex-col gap-1.5">
                  {starters(pathname).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => send(t(s))}
                      className="btn-s inline-flex min-h-10 items-center justify-between gap-3 rounded-lg border border-line-strong bg-surface px-3.5 text-left text-[14px] text-ink"
                    >
                      {t(s)}
                      <span className="text-subtle">
                        <Icon>
                          <path d="M5 12h14" />
                          <path d="m13 6 6 6-6 6" />
                        </Icon>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              S.items.map((item) => <Row key={item.id} item={item} />)
            )}
            {thinking && (
              <div aria-label={t("Working")} className="flex gap-1 py-1.5">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="size-1.5 animate-pulse rounded-full bg-subtle motion-reduce:animate-none" style={{ animationDelay: `${i * 160}ms` }} />
                ))}
              </div>
            )}
          </div>

          <footer className="flex-none border-t border-line px-4 pt-2.5 pb-4">
            <div className="mb-2 flex items-center gap-1.5 px-1 text-[12px] leading-4 text-muted" title={t("Sent with every message, so the assistant knows what you are looking at")}>
              <Icon size={14}>
                <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                <circle cx="12" cy="12" r="3" />
              </Icon>
              <span className="truncate">{t("Sees: {screen}", { screen: t(sees) })}</span>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (canType) send(draft);
              }}
              className="flex items-end gap-2 rounded-lg border border-line-strong bg-surface py-1.5 pr-1.5 pl-3 focus-within:border-ink focus-within:shadow-[0_0_0_1px_#171717]"
            >
              <label htmlFor="as-input" className="absolute size-px overflow-hidden [clip:rect(0_0_0_0)]">
                {t("Message to the assistant")}
              </label>
              <textarea
                id="as-input"
                ref={input}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (canType) send(draft);
                  }
                }}
                rows={Math.min(5, Math.max(1, draft.split("\n").length))}
                placeholder={t(S.waiting === "ask" ? "Type your answer" : S.waiting === "proposal" ? "Approve above, or tell me what to change" : "Ask about this page or an invoice")}
                className="min-h-8 flex-1 resize-none border-0 bg-transparent py-1.5 text-[14px] leading-5 text-ink !outline-none placeholder:text-subtle"
              />
              {S.busy && !S.waiting ? (
                <button type="button" onClick={() => chat.stop()} aria-label={t("Stop")} title={t("Stop")} className="btn-s inline-flex size-8 flex-none items-center justify-center rounded-lg border border-line-strong bg-surface text-ink">
                  <span className="size-2.5 rounded-[2px] bg-ink" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  aria-label={t("Send")}
                  className="btn-p inline-flex size-8 flex-none items-center justify-center rounded-lg border-0 bg-ink text-white disabled:cursor-not-allowed disabled:bg-hover disabled:text-subtle"
                >
                  <Icon>
                    <path d="M12 19V5" />
                    <path d="m6 11 6-6 6 6" />
                  </Icon>
                </button>
              )}
            </form>
          </footer>
        </aside>
      )}
    </>
  );
}
