// For each line's selected take: trim silence, write a 48k mono wav, and a per-frame
// (30 fps) amplitude envelope used to drive the mouth-open value inside seek(t).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const FPS = 30, SR = 48000;
const man = JSON.parse(fs.readFileSync(root + 'audio/voice/manifest.json', 'utf8'));
const out = {};
for (const [id, m] of Object.entries(man)) {
  const take = m.takes.find(t => t.n === m.selected);
  const src = root + 'audio/voice/' + take.file;
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', src, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  const s = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
  let peak = 0; for (const v of s) peak = Math.max(peak, Math.abs(v));
  // speech bounds: first/last 10 ms window whose RMS exceeds -38 dB re peak
  const win = SR / 100, thr = peak * Math.pow(10, -38 / 20);
  const rmsAt = i => { let a = 0; for (let k = i; k < Math.min(i + win, s.length); k++) a += s[k] * s[k]; return Math.sqrt(a / win); };
  let a = 0; while (a < s.length && rmsAt(a) < thr) a += win;
  let b = s.length - win; while (b > a && rmsAt(b) < thr) b -= win;
  const t0 = Math.max(0, a - 0.03 * SR), t1 = Math.min(s.length, b + win + 0.06 * SR);
  const seg = s.subarray(t0, t1);
  // 20 ms fades so trimmed edges never click
  const fade = Math.round(0.02 * SR); const buf = Float32Array.from(seg);
  for (let k = 0; k < fade; k++) { buf[k] *= k / fade; buf[buf.length - 1 - k] *= k / fade; }
  const wav = root + `audio/voice/${id}.wav`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-', '-c:a', 'pcm_s16le', wav], { input: Buffer.from(buf.buffer) });
  // per-frame RMS envelope (window = one frame), normalised to the line's 95th percentile
  const per = SR / FPS, n = Math.ceil(buf.length / per), env = [];
  for (let f = 0; f < n; f++) { let acc = 0, c = 0; for (let k = f * per; k < Math.min((f + 1) * per, buf.length); k++) { acc += buf[k] * buf[k]; c++; } env.push(Math.sqrt(acc / Math.max(1, c))); }
  const sorted = [...env].sort((x, y) => x - y); const p95 = sorted[Math.floor(sorted.length * 0.95)] || 1;
  const norm = env.map(v => +Math.min(1, v / p95).toFixed(3));
  out[id] = { take: take.n, file: `audio/voice/${id}.wav`, duration: +(buf.length / SR).toFixed(3), env: norm };
  console.log(id, 'take', take.n, 'speech', (buf.length / SR).toFixed(3) + 's', 'trimmed', ((t0) / SR).toFixed(2), 'from start');
}
fs.writeFileSync(root + 'audio/env/voices.json', JSON.stringify(out));
