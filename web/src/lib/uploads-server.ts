/**
 * Invoices uploaded on this machine (server only). Each upload is stored in the repo's
 * data/uploads/ folder (gitignored): the original as <id>.<ext>, its pages as <id>/p<n>.png and
 * the record as <id>.json. The fields are read by scripts/extract_upload.py with the local model.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { findDoc, flatten, isDocId, runChecks, type DocRecord, type Extraction, type Split, type UploadInfo } from "./dataset";

export const REPO = path.join(process.cwd(), "..");
export const UPLOAD_DIR = path.join(REPO, "data", "uploads");
export const MAX_BYTES = 20 * 1024 * 1024;
const TIMEOUT_MS = 180_000;

export type UploadExt = UploadInfo["ext"];
export const CONTENT_TYPE: Record<UploadExt, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg" };

/** The file type from its first bytes, whatever its name says. */
export function sniff(b: Uint8Array): UploadExt | null {
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "pdf"; // %PDF
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  return null;
}

export async function readUpload(id: string): Promise<DocRecord | null> {
  if (!isDocId(id)) return null;
  try {
    return JSON.parse(await readFile(path.join(UPLOAD_DIR, `${id}.json`), "utf8")) as DocRecord;
  } catch {
    return null;
  }
}

/** Every stored upload, newest first. */
export async function listUploads(): Promise<DocRecord[]> {
  let names: string[];
  try {
    names = await readdir(UPLOAD_DIR);
  } catch {
    return [];
  }
  const recs = await Promise.all(names.filter((n) => /^doc-[0-9a-f]{12}\.json$/.test(n)).map((n) => readUpload(n.slice(0, -5))));
  return recs.filter((r): r is DocRecord => !!r).sort((a, b) => ((a.uploaded?.at ?? "") < (b.uploaded?.at ?? "") ? 1 : -1));
}

let hashes: Promise<Map<string, string>> | null = null;
/** SHA-256 of every train and test PDF on this machine → its id, worked out once (about a second). */
function challengeHashes(): Promise<Map<string, string>> {
  hashes ??= (async () => {
    const out = new Map<string, string>();
    for (const split of ["train", "test"]) {
      const dir = path.join(REPO, "data", split);
      let names: string[] = [];
      try {
        names = (await readdir(dir)).filter((n) => /^doc-[0-9a-f]{12}\.pdf$/.test(n));
      } catch {
        continue; // not downloaded
      }
      for (const n of names) out.set(createHash("sha256").update(await readFile(path.join(dir, n))).digest("hex"), n.slice(0, -4));
    }
    return out;
  })();
  return hashes;
}

/** The stage the extraction script reports on stderr ("@stage read"), and "saved" once the file is on disk. */
export type UploadStage = "saved" | "read" | "extract" | "check";

export type UploadResult =
  | { ok: true; name: string; id: string; record: DocRecord; split: Split; duplicate: boolean }
  | { ok: false; name: string; error: string; id?: string };

interface ScriptOut {
  ok: boolean;
  extraction: Extraction;
  pages: number;
  method: UploadInfo["method"];
  model: string | null;
  error?: string;
  seconds?: number;
  qrFields?: string[];
}

function runScript(file: string, outDir: string, onStage: (s: UploadStage) => void): Promise<ScriptOut> {
  return new Promise((resolve, reject) => {
    const uv = process.env.UV_BIN || "uv";
    const child = spawn(uv, ["run", "--quiet", "python", "scripts/extract_upload.py", file, "--out-dir", outDir], {
      cwd: REPO,
      env: process.env,
    });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Reading the invoice took longer than 3 minutes."));
    }, TIMEOUT_MS);
    child.stdout.on("data", (d: Buffer) => (out += d.toString()));
    child.stderr.on("data", (d: Buffer) => {
      err += d.toString();
      for (const m of d.toString().matchAll(/^@stage (\w+)$/gm)) {
        if (m[1] === "read" || m[1] === "extract" || m[1] === "check") onStage(m[1]);
      }
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`Could not start the extraction script: ${e.message}`));
    });
    child.on("close", () => {
      clearTimeout(timer);
      const line = out.trim().split("\n").pop() ?? "";
      try {
        resolve(JSON.parse(line) as ScriptOut);
      } catch {
        reject(new Error(err.trim().split("\n").filter((l) => !l.startsWith("@stage")).pop() || "The extraction script gave no answer."));
      }
    });
  });
}

/**
 * Stores one file and reads it. The id is the file's content hash, so the same file uploaded twice
 * (or a challenge invoice uploaded again) comes back as a duplicate of the invoice already there.
 */
export async function processUpload(name: string, bytes: Uint8Array, onStage: (s: UploadStage) => void = () => {}): Promise<UploadResult> {
  if (bytes.byteLength === 0) return { ok: false, name, error: "The file is empty." };
  if (bytes.byteLength > MAX_BYTES) return { ok: false, name, error: "The file is larger than 20 MB." };
  const ext = sniff(bytes);
  if (!ext) return { ok: false, name, error: "Not a PDF, PNG or JPG file." };

  const sha = createHash("sha256").update(bytes).digest("hex");
  const id = `doc-${sha.slice(0, 12)}`;
  // A challenge invoice uploaded again: its id is not its hash, so look its PDF up by content.
  const knownId = (await challengeHashes()).get(sha);
  const known = findDoc(knownId ?? id);
  if (known && known.split !== "upload") return { ok: true, name, id: known.rec.id, record: known.rec, split: known.split, duplicate: true };
  const stored = await readUpload(id);
  if (stored) return { ok: true, name, id, record: stored, split: "upload", duplicate: true };

  await mkdir(UPLOAD_DIR, { recursive: true });
  const file = path.join(UPLOAD_DIR, `${id}.${ext}`);
  await writeFile(file, bytes);
  onStage("saved");

  let out: ScriptOut;
  try {
    out = await runScript(file, path.join(UPLOAD_DIR, id), onStage);
  } catch (e) {
    return { ok: false, name, id, error: e instanceof Error ? e.message : String(e) };
  }
  if (!out.ok) return { ok: false, name, id, error: out.error || "The file could not be read." };

  const failing = runChecks(flatten(out.extraction)).some((c) => c.st === "fail");
  const record: DocRecord = {
    id,
    pages: Math.max(1, out.pages),
    model: out.extraction,
    modelDisp: failing ? "not_pay" : "pay",
    uploaded: {
      name: path.basename(name).slice(0, 200),
      at: new Date().toISOString(),
      method: out.method,
      model: out.model,
      ext,
      ...(out.seconds != null ? { seconds: out.seconds } : {}),
      ...(out.qrFields?.length ? { qrFields: out.qrFields } : {}),
      ...(out.error ? { error: out.error } : {}),
    },
  };
  await writeFile(path.join(UPLOAD_DIR, `${id}.json`), JSON.stringify(record, null, 2));
  return { ok: true, name, id, record, split: "upload", duplicate: false };
}

/** The original file of an upload, for the PDF route. */
export async function uploadFile(id: string): Promise<{ bytes: Buffer; ext: UploadExt; name: string } | null> {
  const rec = await readUpload(id);
  const ext = rec?.uploaded?.ext;
  if (!rec || !ext) return null;
  try {
    return { bytes: await readFile(path.join(UPLOAD_DIR, `${id}.${ext}`)), ext, name: rec.uploaded!.name };
  } catch {
    return null;
  }
}
