# Frontend conventions

The web app for "To Pay, or Not to Pay". Next.js (App Router) + TypeScript + Tailwind v4, pnpm.
It runs on mock data now; later it reads the JSON files the backend's batch run writes
(same shapes as `src/lib/types.ts`), plus one live Modal endpoint for uploads.

## The design is the spec

`design/*.dc.html` are the screens, exported from the design canvas. Each file is plain HTML
with inline styles, a `<helmet><style>` block of hover/responsive rules, template markup
(`{{value}}`, `<sc-for>`, `<sc-if>`) and, at the bottom, a `<script data-dc-script>` that holds
the mock data, the state and the behaviour (`renderVals()`, event handlers).

Port it **exactly**: same text, spacing, sizes, colours, borders, radii, icons, states and
interactions. Do not restyle, simplify or invent. Read the whole file, including the script.

| Design file | Route | Page file |
| --- | --- | --- |
| Main.dc.html | `/` | `src/app/(app)/page.tsx` |
| Queue.dc.html | `/inbox` | `src/app/(app)/inbox/page.tsx` |
| Invoice.dc.html | `/invoices/[id]` | `src/app/(app)/invoices/[id]/page.tsx` |
| Evidence.dc.html | `/invoices/[id]/evidence` | `src/app/(app)/invoices/[id]/evidence/page.tsx` |
| Compare.dc.html | `/invoices/[id]/compare` | `src/app/(app)/invoices/[id]/compare/page.tsx` |
| Upload.dc.html | `/upload` | `src/app/(app)/upload/page.tsx` |
| PaymentRun.dc.html | `/payment-run` | `src/app/(app)/payment-run/page.tsx` |
| Vendors.dc.html | `/vendors` | `src/app/(app)/vendors/page.tsx` |
| Audit.dc.html | `/audit` | `src/app/(app)/audit/page.tsx` |
| Evaluation.dc.html | `/accuracy` | `src/app/(app)/accuracy/page.tsx` |
| Settings.dc.html | `/settings` | `src/app/(app)/settings/page.tsx` |
| OtherDocs.dc.html | `/documents` | `src/app/(app)/documents/page.tsx` |
| Mobile.dc.html | `/approve` (phone, no sidebar) | `src/app/approve/page.tsx` |
| Demo.dc.html | `/demo` | `src/app/(app)/demo/page.tsx` |

Links in the design (`href="Invoice.dc.html"`) map to `src/lib/routes.ts`. A link to the
invoice detail without an id goes to the invoice that screen is about, else `inv-001`.

## What already exists (shared — do not edit)

- `src/components/AppShell.tsx`: the sidebar (`header.sb` in the design). Every page under
  `(app)/` already has it. Do **not** port the `<header class="sb">` again; port what is
  inside `<main>`.
- `src/app/globals.css`: fonts (IBM Plex Sans/Mono), colour tokens (`bg-page`, `text-ink`,
  `text-muted`, `border-line`, `text-pay`, `bg-stop-bg`, …) and helper classes from the
  design (`num`, `mono`, `lnk`, `btn-p`, `btn-s`, `row`, `tile`, `sk`).
- `src/lib/types.ts`: `Invoice` and friends (the contract with the backend).
- `src/lib/constants.ts`: `CHECKS`, `DECISION_STYLE`, `STATUS_STYLE`, labels, `TODAY`.
- `src/lib/format.ts`: `fmt` (12'400.00), `money`, `chf`, `days`, `dmy`, `dueText`, `receivedText`.
- `src/data/invoices.ts`: the 12 mock invoices every screen shares (`INVOICES`, `getInvoice`).

If you need a change to a shared file, do not make it: say so in your report.

## Where your code goes

- Page: the page file in the table above (replace the stub).
- Components: `src/components/<screen>/…` (e.g. `src/components/inbox/InvoiceTable.tsx`).
- Screen-only mock data (vendors, audit events, metrics, settings…): `src/data/<screen>.ts`,
  typed. Invoices always come from `src/data/invoices.ts`, never a copy.
- Interactive parts are client components (`"use client"`); keep the page file a server
  component that renders them when practical.

## Styling

- Tailwind classes, with arbitrary values for exact numbers (`h-[38px]`, `text-[13px]`,
  `shadow-[inset_0_-2px_0_#171717]`). Use the tokens above where the colour matches.
- `style={{…}}` only for values computed at runtime.
- Port the design's hover rules and `@media` rules (Tailwind `hover:` / `max-[960px]:`).
- Inline SVG icons exactly as in the design (JSX attribute names: `strokeWidth`, …).

## States

Every screen has `normal`, `empty`, `loading` and `error` views (the `view` tweak in the
design). Drive them with the `?view=` query param (`/inbox?view=loading`). Read it with
`useSearchParams()` inside a client component wrapped in `<Suspense>`.

## Next.js version

This is Next.js 16: route `params` and `searchParams` are Promises, and `cacheComponents` is on.
When unsure, read `node_modules/next/dist/docs/`.

## Checks

Run `pnpm exec tsc --noEmit` and `pnpm exec eslint <your files>`. Several people work in this
folder at once: do not run `pnpm dev`, `pnpm build`, or commit.
