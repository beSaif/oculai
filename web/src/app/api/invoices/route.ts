import { connection } from "next/server";
import { listUploads, MAX_BYTES, processUpload, type UploadResult } from "@/lib/uploads-server";

/**
 * Invoices uploaded on this machine.
 *
 * GET lists the stored uploads (newest first), so they survive a reload.
 *
 * POST takes multipart form data with one or more files (any field name), at most 20 MB each:
 * PDF, PNG or JPG, checked by their first bytes. Each is stored under data/uploads/ and read with
 * the local model (scripts/extract_upload.py). The answer is `{ results: UploadResult[] }`, in
 * the order of the files. With `Accept: application/x-ndjson` the answer streams instead, one JSON
 * object per line: `{ file, stage }` as each file moves on, then `{ file, result }`.
 */
export async function GET() {
  await connection();
  return Response.json({ uploads: await listUploads() }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "Send the files as multipart/form-data." }, { status: 400 });
  }
  const files = [...form.values()].filter((v): v is File => typeof v === "object" && "arrayBuffer" in v);
  if (!files.length) return Response.json({ error: "No file in the request." }, { status: 400 });

  const one = async (f: File, stage: (s: string) => void): Promise<UploadResult> => {
    if (f.size > MAX_BYTES) return { ok: false, name: f.name, error: "The file is larger than 20 MB." };
    try {
      return await processUpload(f.name || "upload", new Uint8Array(await f.arrayBuffer()), stage);
    } catch (e) {
      return { ok: false, name: f.name, error: e instanceof Error ? e.message : String(e) };
    }
  };

  if (!(req.headers.get("accept") ?? "").includes("application/x-ndjson")) {
    const results: UploadResult[] = [];
    // One at a time: the local model reads one invoice at a time anyway.
    for (const f of files) results.push(await one(f, () => {}));
    return Response.json({ results });
  }

  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const send = (o: unknown) => ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      for (const [i, f] of files.entries()) send({ file: i, result: await one(f, (stage) => send({ file: i, stage })) });
      ctrl.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}
