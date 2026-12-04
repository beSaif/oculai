import { readFile } from "node:fs/promises";
import path from "node:path";
import { findDoc } from "@/lib/dataset";

/**
 * One page of a train or test invoice as an image, read from cache/web-pages/
 * (built with `make web-layout`; not in git). `?v=photo` gives the photo before it was straightened.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await ctx.params;
  const doc = findDoc(id);
  const page = Number(n);
  if (!doc || !Number.isInteger(page) || page < 1 || page > doc.rec.pages) return new Response("Unknown page", { status: 404 });
  const photo = new URL(req.url).searchParams.get("v") === "photo";
  const file = path.join(process.cwd(), "..", "cache", "web-pages", doc.rec.id, `p${page}${photo ? "-photo" : ""}.jpg`);
  try {
    const jpg = await readFile(file);
    return new Response(new Uint8Array(jpg), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" },
    });
  } catch {
    return new Response("The page image is not on this machine. Run `make web-layout` in the repo root.", { status: 404 });
  }
}
