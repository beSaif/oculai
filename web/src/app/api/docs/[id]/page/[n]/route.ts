import { readFile } from "node:fs/promises";
import path from "node:path";
import { findDoc } from "@/lib/dataset";
import { CONTENT_TYPE, readUpload, uploadFile, UPLOAD_DIR } from "@/lib/uploads-server";

const HF_PAGES_BASE =
  "https://huggingface.co/datasets/RishyanthReddy/artificialy-invoice-classification-eval/resolve/main/web_pages";

/**
 * One page of a train or test invoice as an image, read from cache/web-pages/
 * (built with `make web-layout`; not in git), or fetched from the public Hugging Face dataset when
 * the local cache is absent. `?v=photo` gives the photo before it was straightened.
 * An uploaded invoice's pages come from data/uploads/<id>/p<n>.png; an uploaded image is its own page 1.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await ctx.params;
  const doc = findDoc(id);
  const page = Number(n);
  if (!doc) return uploadPage(id, page);
  if (!Number.isInteger(page) || page < 1 || page > doc.rec.pages) return new Response("Unknown page", { status: 404 });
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

async function uploadPage(id: string, page: number): Promise<Response> {
  const rec = await readUpload(id);
  if (!rec?.uploaded || !Number.isInteger(page) || page < 1 || page > rec.pages) return new Response("Unknown page", { status: 404 });
  const headers = (type: string) => ({ "Content-Type": type, "Cache-Control": "private, max-age=3600" });
  if (rec.uploaded.ext !== "pdf") {
    const up = await uploadFile(id);
    return up ? new Response(new Uint8Array(up.bytes), { headers: headers(CONTENT_TYPE[up.ext]) }) : new Response("Unknown page", { status: 404 });
  }
  try {
    const png = await readFile(path.join(UPLOAD_DIR, id, `p${page}.png`));
    return new Response(new Uint8Array(png), { headers: headers("image/png") });
  } catch {
    return new Response("The page image is missing.", { status: 404 });
  }
}
