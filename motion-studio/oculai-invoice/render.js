// render.js: frame-exact render of index.html with Playwright + ffmpeg.
//
//   node render.js                        1920x1080, 60 fps, mixed audio -> out/oculAI_invoice.mp4 (+ out/aocul_invoice.mp4)
//   node render.js --silent --scale 0.5   silent animatic at half resolution -> out/animatic.mp4
//   node render.js --aspect 9x16          portrait (1080x1920) -> out/oculAI_invoice_9x16.mp4  (also 1x1)
//   options: --fps 60  --workers N  --from 0 --to 20  --out path.mp4
//
// Each worker opens the page once and calls window.seek(t) for its share of frames; t = frame / fps exactly.
// Frames are written as high-quality JPEGs, then encoded with libx264 CRF 16, yuv420p, BT.709 tags.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serve } from './tools/serve.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const flag = (k) => args.includes(k);
const TL = JSON.parse(fs.readFileSync(path.join(ROOT, 'timeline.json'), 'utf8'));
const fps = +opt('--fps', 60), scale = +opt('--scale', 1), aspect = opt('--aspect', '16x9');
const t0 = +opt('--from', 0), t1 = +opt('--to', TL.duration);
const silent = flag('--silent');
const workers = +opt('--workers', Math.max(2, Math.min(8, Math.floor(os.cpus().length * 0.75))));
const tag = aspect === '16x9' ? '' : `_${aspect}`;
const outFile = path.resolve(ROOT, opt('--out', silent ? `out/animatic${tag}.mp4` : `out/oculAI_invoice${tag}.mp4`));
const mix = path.join(ROOT, 'audio', 'mix.wav');
if (!silent && !fs.existsSync(mix)) {
  console.error('audio/mix.wav is missing: run `node sound.js` first (or pass --silent for an animatic).');
  process.exit(1);
}

const frames = Math.round((t1 - t0) * fps);
const dir = path.join(ROOT, 'build', `frames${tag}_${scale}`);
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
fs.mkdirSync(path.dirname(outFile), { recursive: true });

const srv = await serve();
const browser = await chromium.launch();
const started = Date.now(); let done = 0;
async function work(w) {
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  page.on('pageerror', (e) => { console.error('pageerror:', e.message); process.exitCode = 1; });
  await page.goto(`${srv.url}/index.html?scale=${scale}&aspect=${aspect}`);
  await page.waitForFunction(() => window.READY === true, null, { timeout: 60000 });
  for (let f = w; f < frames; f += workers) {
    const t = +(t0 + f / fps).toFixed(6);
    const b64 = await page.evaluate((t) => { window.seek(t); return document.getElementById('c').toDataURL('image/jpeg', 0.96).split(',')[1]; }, t);
    fs.writeFileSync(path.join(dir, `f_${String(f).padStart(5, '0')}.jpg`), Buffer.from(b64, 'base64'));
    if (++done % 60 === 0) process.stdout.write(`\r${done}/${frames} frames  ${((Date.now() - started) / 1000).toFixed(0)} s`);
  }
  await page.close();
}
await Promise.all(Array.from({ length: workers }, (_, w) => work(w)));
await browser.close(); srv.close();
console.log(`\rrendered ${frames} frames with ${workers} workers in ${((Date.now() - started) / 1000).toFixed(0)} s`);

const ff = ['-y', '-v', 'error', '-framerate', String(fps), '-i', path.join(dir, 'f_%05d.jpg')];
if (!silent) ff.push('-ss', String(t0), '-t', String(t1 - t0), '-i', mix);
ff.push('-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-profile:v', 'high', '-tune', 'animation',
  '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv', '-movflags', '+faststart');
if (!silent) ff.push('-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-shortest');
ff.push(outFile);
const r = spawnSync('ffmpeg', ff, { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status || 1);
console.log('wrote', path.relative(ROOT, outFile));
if (!silent && aspect === '16x9' && !opt('--out')) {
  // the brief names the deliverable both out/oculAI_invoice.mp4 and out/aocul_invoice.mp4: ship both
  fs.copyFileSync(outFile, path.join(ROOT, 'out', 'aocul_invoice.mp4'));
  console.log('copied to out/aocul_invoice.mp4');
}
