import { readFile } from "node:fs/promises";
import path from "node:path";
import { findDoc } from "@/lib/dataset";
import { CONTENT_TYPE, uploadFile } from "@/lib/uploads-server";

/**
 * The original PDF of a train or test invoice, read from the repo's data/ folder
 * (downloaded with `make download-data`; 337 MB, not in git). An uploaded invoice is served
 * from data/uploads/ as it was uploaded: a PDF, PNG or JPG.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const doc = findDoc(id);
  if (!doc) {
    const up = await uploadFile(id);
    if (!up) return new Response("Unknown invoice", { status: 404 });
    return new Response(new Uint8Array(up.bytes), {
      headers: {
        "Content-Type": CONTENT_TYPE[up.ext],
        "Content-Disposition": `inline; filename="${id}.${up.ext}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  }
  const file = path.join(process.cwd(), "..", "data", doc.split, `${doc.rec.id}.pdf`);
  try {
    const pdf = await readFile(file);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${doc.rec.id}.pdf"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return new Response("The PDF is not on this machine. Run `make download-data` in the repo root.", { status: 404 });
  }
}
