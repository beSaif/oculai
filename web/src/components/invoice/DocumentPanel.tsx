"use client";

import Link from "next/link";
import { routes } from "@/lib/routes";
import type { Ctx } from "./derive";
import { Paper } from "./Paper";
import { ParsedView } from "./ParsedView";
import { actions, type DocMode } from "./store";
import { BP, BS, ChevLeft, ChevRight, PULSE, Svg } from "./ui";

const ZOOMS = [100, 125, 150] as const;

const MODES: ReadonlyArray<readonly [DocMode, string]> = [
  ["original", "Original"],
  ["parsed", "Parsed"],
];

export function DocumentPanel({
  c,
  prevId,
  nextId,
  onSelect,
  onRetry,
}: {
  c: Ctx;
  prevId: string | null;
  nextId: string | null;
  onSelect: (id: string) => void;
  onRetry: () => void;
}) {
  const { inv, S } = c;
  const zoom = S.zoom;
  const parsed = S.docMode === "parsed";

  const tb =
    "inline-flex min-h-9 items-center gap-1 rounded-lg border border-solid bg-white text-[13px] font-medium disabled:cursor-not-allowed " + BS;
  const tbOn = "border-line-strong text-body";
  const tbOff = "border-[#e5e5e5] text-[#d4d4d4]";

  return (
    <section aria-label="Original document" className="flex min-w-0 flex-1 flex-col gap-3">
      <div
        role="toolbar"
        aria-label="Document"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[rgba(23,23,23,0.10)] bg-white px-2 py-1.5"
      >
        <div className="flex items-center gap-1">
          <button
            className={`${tb} pr-3 pl-2 ${prevId ? tbOn : tbOff}`}
            onClick={() => prevId && onSelect(prevId)}
            disabled={!prevId}
            aria-label="Previous invoice"
          >
            <ChevLeft />
            Previous
          </button>
          <button
            className={`${tb} pr-2 pl-3 ${nextId ? tbOn : tbOff}`}
            onClick={() => nextId && onSelect(nextId)}
            disabled={!nextId}
            aria-label="Next invoice"
          >
            Next
            <ChevRight />
          </button>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Show" className="flex gap-0.5 rounded-lg border border-line-strong p-0.5">
            {MODES.map(([m, label]) => (
              <button
                key={m}
                onClick={() => actions.setDocMode(m)}
                aria-pressed={S.docMode === m}
                className={`min-h-8 rounded-md border-0 px-3 text-[13px] font-medium ${S.docMode === m ? "bg-ink text-white" : "bg-transparent text-body"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center">
            <button
              disabled
              aria-label="Previous page"
              className="flex size-8 items-center justify-center border-0 bg-transparent text-[#d4d4d4] disabled:cursor-not-allowed"
            >
              <ChevLeft />
            </button>
            <span className="num text-[13px] whitespace-nowrap text-body">1 / {inv.id === "inv-006" ? 4 : 1}</span>
            <button
              disabled
              aria-label="Next page"
              className="flex size-8 items-center justify-center border-0 bg-transparent text-[#d4d4d4] disabled:cursor-not-allowed"
            >
              <ChevRight />
            </button>
          </div>
          <div role="group" aria-label="Zoom" className="flex gap-0.5 rounded-lg border border-line-strong p-0.5">
            {ZOOMS.map((z) => (
              <button
                key={z}
                onClick={() => actions.setZoom(z)}
                aria-pressed={zoom === z}
                disabled={parsed}
                className={`num min-h-8 min-w-11 rounded-md border-0 px-2 text-[13px] font-medium disabled:cursor-not-allowed disabled:opacity-40 ${zoom === z ? "bg-ink text-white" : "bg-transparent text-body"}`}
              >
                {z}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {parsed ? (
        <p className="m-0 px-1 text-[12px] leading-4 text-muted">The extraction, without the paper. Switch to Original to compare a value with what is printed.</p>
      ) : (
      <div aria-label="Legend" className="flex flex-wrap px-1 gap-x-5 gap-y-2 text-[12px] leading-4 text-muted">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="h-2.5 w-[18px] rounded-[2px] bg-[#fde68a]" />
          Read by OCR
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="h-2.5 w-[18px] rounded-[2px] bg-[#fed7aa] shadow-[inset_0_-2px_0_#c2410c]" />
          Below 0.85, check by eye
        </span>
        <span className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="box-border h-2.5 w-[18px] rounded-[6px_4px_7px_5px] border-[1.5px] border-solid border-[#b42318]"
          />
          A check failed here
        </span>
        <span>Hover a value to see what was read, click to correct it</span>
      </div>
      )}

      <div className="box-border flex-1 overflow-auto rounded-lg border border-[rgba(23,23,23,0.10)] bg-hover px-5 py-6">
        {c.isNormal && parsed && <ParsedView c={c} />}
        {c.isNormal && !parsed && <Paper c={c} />}

        {c.isLoading && (
          <div
            aria-busy="true"
            aria-label="Loading the original file"
            className="mx-auto box-border max-w-[640px] bg-white px-11 py-10 shadow-[0_1px_2px_rgba(23,23,23,0.08),0_8px_24px_rgba(23,23,23,0.08)]"
          >
            <div role="status" className="mb-7 flex items-center gap-2 text-[13px] text-body">
              <Svg stroke="#171717" join={false}>
                <path d="M12 3a9 9 0 1 0 9 9" />
              </Svg>
              Reading page 1 of 1…
            </div>
            <div className={`flex flex-col gap-3 ${PULSE}`}>
              <div className="flex justify-between">
                <span className="h-[18px] w-[42%] bg-hover" />
                <span className="h-6 w-[24%] bg-hover" />
              </div>
              <span className="h-3 w-[55%] bg-hover" />
              <span className="h-3 w-[36%] bg-hover" />
              <div className="mt-6 flex justify-between">
                <span className="h-14 w-[30%] bg-hover" />
                <span className="h-14 w-[34%] bg-hover" />
              </div>
              <span className="mt-4 h-px bg-[#e5e5e5]" />
              <span className="h-3.5 w-full bg-hover" />
              <span className="h-3.5 w-full bg-hover" />
              <span className="h-3.5 w-full bg-hover" />
              <span className="mt-2 h-3.5 w-[40%] self-end bg-hover" />
              <span className="h-5 w-[30%] self-end bg-hover" />
              <span className="mt-8 h-3 w-[70%] bg-hover" />
            </div>
          </div>
        )}

        {c.isError && (
          <div
            role="alert"
            className="mx-auto my-12 box-border flex max-w-[520px] flex-col items-start gap-3 rounded-lg border border-[rgba(23,23,23,0.10)] bg-white p-8"
          >
            <Svg size={24} stroke="#b42318">
              <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
              <path d="M14 3v5h5" />
              <path d="m10 13 4 4" />
              <path d="m14 13-4 4" />
            </Svg>
            <h2 className="m-0 text-[16px] leading-6 font-medium text-ink">
              Couldn&apos;t load the original file. The extracted data is still shown.
            </h2>
            <p className="m-0 text-[13px] text-muted">
              The file store didn&apos;t answer for <span className="font-mono text-[12px]">{inv.file}</span>. Fields, checks and the
              decision on the right come from the copy read at {inv.received.slice(11, 16)}, so you can still decide.
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              <button
                onClick={onRetry}
                className={`inline-flex min-h-9 items-center gap-2 rounded-lg border border-ink bg-ink px-4 text-[14px] font-medium text-white ${BP}`}
              >
                <Svg>
                  <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                  <path d="M21 3v5h-5" />
                </Svg>
                Retry
              </button>
              <Link className="lnk inline-flex min-h-9 items-center px-2 text-[14px]" href={routes.audit}>
                See ingest log
              </Link>
            </div>
          </div>
        )}
      </div>

    </section>
  );
}
