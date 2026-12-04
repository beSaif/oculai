import Link from "next/link";
import { INVOICES } from "@/data/invoices";
import { routes } from "@/lib/routes";
import { TODAY } from "@/lib/constants";
import { DecisionChip } from "./DecisionChip";

const todays = INVOICES.filter((x) => x.received.startsWith(TODAY));
const recent = [...todays].sort((a, b) => b.received.localeCompare(a.received)).slice(0, 5);

const card = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-white";
const h2 = "m-0 text-base leading-6 font-medium text-ink";
const icon = {
  "aria-hidden": true,
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "#171717",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  className: "mt-0.5 flex-none",
} as const;

export function UploadAside() {
  return (
    <aside className="flex min-w-0 max-w-[420px] flex-[1_1_320px] flex-col gap-4">
      <section aria-labelledby="priv-title" className={`${card} p-5`}>
        <h2 id="priv-title" className={`${h2} mb-3`}>
          What happens to your files
        </h2>
        <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
          <li className="flex gap-2.5">
            <svg {...icon}>
              <rect x="3" y="4" width="18" height="7" rx="1" />
              <rect x="3" y="13" width="18" height="7" rx="1" />
              <path d="M7 7.5h.01" />
              <path d="M7 16.5h.01" />
            </svg>
            <div>
              <div className="font-medium text-ink">Processed on your own servers</div>
              <div className="text-[13px] text-muted">
                OCR, Apertus 8B (extraction) and Apertus 70B (decision) run on <span className="mono">gpu-01.internal</span>.
              </div>
            </div>
          </li>
          <li className="flex gap-2.5">
            <svg {...icon}>
              <rect x="4" y="11" width="16" height="10" rx="1" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
            <div>
              <div className="font-medium text-ink">Nothing leaves the network</div>
              <div className="text-[13px] text-muted">No calls to external or closed AI services while files are processed.</div>
            </div>
          </li>
          <li className="flex gap-2.5">
            <svg {...icon}>
              <path d="M21 8v13H3V8" />
              <path d="M1 3h22v5H1z" />
              <path d="M10 12h4" />
            </svg>
            <div>
              <div className="font-medium text-ink">Originals kept 10 years</div>
              <div className="text-[13px] text-muted">Stored unchanged, as required for accounting records (Swiss OR art. 958f).</div>
            </div>
          </li>
          <li className="flex gap-2.5">
            <svg {...icon}>
              <path d="M8 6h13" />
              <path d="M8 12h13" />
              <path d="M8 18h13" />
              <path d="M3 6h.01" />
              <path d="M3 12h.01" />
              <path d="M3 18h.01" />
            </svg>
            <div>
              <div className="font-medium text-ink">Every step is logged</div>
              <div className="text-[13px] text-muted">
                Who uploaded, what was read and which checks ran. See the{" "}
                <Link className="lnk font-medium" href={routes.audit}>
                  audit log
                </Link>
                .
              </div>
            </div>
          </li>
        </ul>
      </section>

      <section aria-labelledby="tips-title" className={`${card} p-5`}>
        <h2 id="tips-title" className={`${h2} mb-2`}>
          Get the best read
        </h2>
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-[18px] text-[13px] text-body">
          <li>The supplier&apos;s original PDF reads best.</li>
          <li>Photos: page flat, in daylight, all four corners in frame.</li>
          <li>One invoice per file. Multi-page invoices are fine.</li>
          <li>
            Fields read below <span className="num">0.85</span> confidence go to a person to confirm.
          </li>
        </ul>
      </section>

      <section aria-labelledby="recent-title" className={card}>
        <div className="flex items-baseline justify-between gap-2 px-5 pt-4 pb-2">
          <h2 id="recent-title" className={h2}>
            Received today
          </h2>
          <span className="num text-xs text-muted">{todays.length} files</span>
        </div>
        {recent.map((r) => (
          <Link
            key={r.id}
            href={routes.invoice(r.id)}
            className="box-border flex min-h-11 items-center justify-between gap-3 border-t border-[rgba(23,23,23,0.10)] px-5 py-2 text-body no-underline hover:bg-[#fafafa]"
          >
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-medium text-ink">{r.vendor}</span>
              <span className="mono block truncate text-xs text-muted">
                {r.received.slice(11)} · {r.file}
              </span>
            </span>
            <DecisionChip decision={r.decision} />
          </Link>
        ))}
      </section>
    </aside>
  );
}
