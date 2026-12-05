import { readFile } from "node:fs/promises";
import path from "node:path";
import { findDoc } from "@/lib/dataset";

const HF_PAGES_BASE =
  "https://huggingface.co/datasets/RishyanthReddy/artificialy-invoice-classification-eval/resolve/main/web_pages";

/**
 * One page of a train or test invoice as an image, read from cache/web-pages/
 * (or fetched from public Hugging Face dataset when local cache is absent).
 * `?v=photo` gives the photo before it was straightened.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await ctx.params;
  const doc = findDoc(id);
  const page = Number(n);
  if (!doc || !Number.isInteger(page) || page < 1 || page > doc.rec.pages) return new Response("Unknown page", { status: 404 });
  const photo = new URL(req.url).searchParams.get("v") === "photo";
  const filename = `p${page}${photo ? "-photo" : ""}.jpg`;
  const file = path.join(process.cwd(), "..", "cache", "web-pages", doc.rec.id, filename);
  try {
    const jpg = await readFile(file);
    return new Response(new Uint8Array(jpg), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" },
    });
  } catch {
    try {
      const upstream = await fetch(`${HF_PAGES_BASE}/${doc.rec.id}/${filename}`);
      if (upstream.ok) {
        const buf = await upstream.arrayBuffer();
        return new Response(buf, {
          headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" },
        });
      }
    } catch {
      /* fall through to 404 */
    }
    return new Response("The page image is not on this machine. Run `make fetch-data` or `make web-layout` in the repo root.", { status: 404 });
  }
}
