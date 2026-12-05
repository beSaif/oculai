// sound.js: the sound bed, synthesized in code on the film's own timeline, then the ffmpeg mix.
//
//   node sound.js        -> audio/bed.wav (sound design only), audio/mix.wav (voice + ducked bed, -14 LUFS)
//
// Event times are read from index.html itself (the same E / SNAP tables the picture uses), so the sound can never
// drift from the picture. Every noise source is a seeded mulberry32: the bed is bit-identical on every run.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serve } from './tools/serve.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const AUDIO = path.join(ROOT, 'audio');
const SR = 48000;

// ---- 1. read the picture's event times -------------------------------------------------------------
const srv = await serve();
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${srv.url}/index.html?scale=0.25`);
await page.waitForFunction(() => window.READY === true);
const ev = await page.evaluate(`({ E, SNAP, TL, chips: CHIPS.map((_, i) => chipT(i)), delays: TRAVEL_DELAY })`);
await browser.close(); srv.close();
const { E, SNAP, TL, chips, delays } = ev;
const DUR = TL.duration;
const N = Math.round(DUR * SR);
const L = new Float32Array(N), R = new Float32Array(N);

// ---- 2. tiny synth ----------------------------------------------------------------------------------
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const TAU = Math.PI * 2;
const dB = (x) => Math.pow(10, x / 20);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
function add(t0, n, fn, gain = 1, pan = 0) {
  // fn(i, tt) -> sample; equal-power pan
  const s0 = Math.round(t0 * SR), gl = Math.cos((pan + 1) * Math.PI / 4) * gain, gr = Math.sin((pan + 1) * Math.PI / 4) * gain;
  for (let i = 0; i < n; i++) {
    const k = s0 + i; if (k < 0 || k >= N) continue;
    const v = fn(i, i / SR); L[k] += v * gl; R[k] += v * gr;
  }
}
// RBJ biquad, coefficients recomputed per sample from a frequency function (cheap enough at this length)
function biquad(type) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x, f, q = 0.8) => {
    const w = TAU * clamp(f, 20, SR * 0.45) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q);
    let b0, b1, b2; const a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
    if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
    else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
    else { b0 = al; b1 = 0; b2 = -al; } // band-pass, 0 dB peak
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y; return y;
  };
}
const env = (tt, a, d) => (tt < a ? tt / a : Math.exp(-(tt - a) / d)); // attack (linear) + exponential decay

// a soft sine "tick": short, round, no click (raised-cosine attack)
function tick(t, f, gain, pan = 0, dec = 0.035) {
  add(t, Math.round(dec * 8 * SR), (i, tt) => Math.sin(TAU * f * tt) * (tt < 0.002 ? 0.5 - 0.5 * Math.cos(Math.PI * tt / 0.002) : 1) * Math.exp(-tt / dec), gain, pan);
}
// filtered-noise whoosh with a moving band centre
function whoosh(t, dur, f0, f1, gain, pan0 = 0, pan1 = 0, seed = 1, q = 1.2) {
  const rnd = mulberry32(seed), bp = biquad('bp'), n = Math.round(dur * SR);
  const s0 = Math.round(t * SR);
  for (let i = 0; i < n; i++) {
    const u = i / n, f = f0 * Math.pow(f1 / f0, u), shape = Math.sin(Math.PI * Math.pow(u, 0.7)) ** 2;
    const v = bp(rnd() * 2 - 1, f, q) * shape * gain, pan = pan0 + (pan1 - pan0) * u;
    const k = s0 + i; if (k < 0 || k >= N) continue;
    L[k] += v * Math.cos((pan + 1) * Math.PI / 4); R[k] += v * Math.sin((pan + 1) * Math.PI / 4);
  }
}
// low body thump: pitch-dropping sine + a little low-passed noise
function thump(t, f0, f1, dec, gain, seed = 7, noise = 0.35) {
  const rnd = mulberry32(seed), lp = biquad('lp'); let ph = 0;
  add(t, Math.round(dec * 7 * SR), (i, tt) => {
    const f = f1 + (f0 - f1) * Math.exp(-tt / 0.04); ph += TAU * f / SR;
    const e = (tt < 0.003 ? tt / 0.003 : 1) * Math.exp(-tt / dec);
    return (Math.sin(ph) + noise * lp(rnd() * 2 - 1, 900, 0.7) * Math.exp(-tt / 0.03)) * e;
  }, gain);
}

// ---- 3. the cues -------------------------------------------------------------------------------------
// room tone: very quiet warm noise under everything (glues the cues; ducked with the rest of the bed)
{ const rnd = mulberry32(11), lp = biquad('lp'), hp = biquad('hp');
  add(0, N, (i, tt) => hp(lp(rnd() * 2 - 1, 700, 0.6), 60, 0.7) * clamp(tt / 0.05) * clamp((DUR - tt) / 0.6), dB(-44)); }

// ARRIVE: paper slides across the desk (already moving at frame 1), then settles on it
{ const rnd = mulberry32(21), bp = biquad('bp'), lp = biquad('lp');
  const dur = E.land + 0.12;
  add(0, Math.round(dur * SR), (i, tt) => {
    const u = tt / dur, speed = Math.pow(1 - u, 1.3);                     // friction fades as the sheet slows
    const grain = 0.6 + 0.4 * Math.sin(TAU * 31 * tt + 2 * Math.sin(TAU * 7 * tt));
    return bp(rnd() * 2 - 1, 1800 + 2600 * speed, 0.9) * speed * grain + 0.3 * lp(rnd() * 2 - 1, 400, 0.7) * speed;
  }, dB(-17), -0.25); }
thump(E.land - 0.02, 120, 62, 0.07, dB(-15), 3, 0.6);                 // the sheet lands: soft, papery, low
whoosh(E.land - 0.03, 0.22, 5000, 2500, dB(-30), 0.1, 0.2, 5);         // air pushed out from under it

// READ: scan hum (two soft partials + a band of air that rises with the scan line), box snaps, column guides
{ const t0 = E.scan0 - 0.05, t1 = E.scan1 + 0.15, rnd = mulberry32(31), bp = biquad('bp');
  add(t0, Math.round((t1 - t0) * SR), (i, tt) => {
    const u = tt / (t1 - t0), e = clamp(tt / 0.25) * clamp((t1 - t0 - tt) / 0.3);
    const trem = 0.8 + 0.2 * Math.sin(TAU * 5.5 * tt);
    return e * (trem * (0.55 * Math.sin(TAU * 98 * tt) + 0.3 * Math.sin(TAU * 196.4 * tt) + 0.12 * Math.sin(TAU * 294 * tt))
      + 0.9 * bp(rnd() * 2 - 1, 900 + 2200 * u, 2.5));
  }, dB(-31), 0); }
const boxKeys = Object.keys(SNAP).sort((a, b) => SNAP[a] - SNAP[b]);
boxKeys.forEach((k, j) => tick(SNAP[k], 2300 + (j % 3) * 180, dB(-33), -0.3 + (j % 4) * 0.2, 0.018));
[0, 1, 2].forEach((j) => tick(E.cols + j * 0.08, 1500 + j * 120, dB(-31), -0.1 + j * 0.1, 0.03));
chips.forEach((t, j) => { whoosh(t - 0.02, 0.2, 1400, 4200, dB(-33), -0.1, 0.5, 40 + j); tick(t + 0.2, 1900 + j * 60, dB(-35), 0.5, 0.02); });

// JUDGE: model node blooms, page thumbnail + chips feed in, processing shimmer, then one tick per check
{ const t = E.node; add(t, Math.round(0.9 * SR), (i, tt) => env(tt, 0.02, 0.28) * (Math.sin(TAU * 220 * tt) + 0.5 * Math.sin(TAU * 330 * tt) + 0.2 * Math.sin(TAU * 440 * tt)), dB(-31), 0.45); }
whoosh(E.thumb, 0.35, 900, 2600, dB(-33), -0.2, 0.5, 51);
whoosh(E.chipsIn, 0.4, 2600, 1100, dB(-34), 0.2, 0.5, 52);
{ const t0 = E.process, t1 = E.processEnd + 0.1;
  add(t0, Math.round((t1 - t0) * SR), (i, tt) => {
    const d = t1 - t0, e = clamp(tt / 0.1) * clamp((d - tt) / 0.15), p = 0.5 + 0.5 * Math.sin(TAU * 9 * tt);
    return e * p * (Math.sin(TAU * 660 * tt) * 0.5 + Math.sin(TAU * 990 * tt) * 0.25);
  }, dB(-38), 0.4); }
E.item.forEach((t, j) => whoosh(t - 0.03, 0.18, 1200, 2400, dB(-38), 0.3, 0.2, 60 + j));
// pass: two-note up, soft and neutral · warning: single mid note · fail: muted low minor second
tick(E.resolve[0], 1046.5, dB(-27), 0.15, 0.06); tick(E.resolve[0] + 0.055, 1568, dB(-30), 0.15, 0.07);
tick(E.resolve[1], 1046.5, dB(-27), 0.15, 0.06); tick(E.resolve[1] + 0.055, 1568, dB(-30), 0.15, 0.07);
tick(E.resolve[2], 784, dB(-26), 0.15, 0.09);
tick(E.resolve[3], 392, dB(-23), 0.1, 0.12); tick(E.resolve[3] + 0.008, 415.3, dB(-27), 0.1, 0.1);
// the blank total field pulses red: a low double pulse under "missing"
thump(E.resolve[3] + 0.01, 90, 70, 0.09, dB(-22), 71, 0.1);
thump(E.resolve[3] + 0.465, 90, 70, 0.08, dB(-28), 72, 0.1);

// VERDICT: the risk bar fills with a quiet rising tone, the count ticks, then the stamp lands with a low thud
{ const t0 = E.barP, t1 = E.count1 + 0.05; let ph = 0;
  add(t0, Math.round((t1 - t0) * SR), (i, tt) => {
    const d = t1 - t0, u = tt / d, f = 280 + 260 * u * u; ph += TAU * f / SR;
    return clamp(tt / 0.08) * clamp((d - tt) / 0.06) * (Math.sin(ph) * 0.6 + Math.sin(2 * ph) * 0.15);
  }, dB(-35), 0.35); }
for (let j = 0; j < 12; j++) { const u = j / 11; tick(E.count0 + (E.count1 - E.count0) * (1 - Math.pow(1 - u, 2)), 2600 + 300 * u, dB(-36), 0.35, 0.012); }
whoosh(E.stamp - 0.2, 0.22, 600, 2400, dB(-30), 0.4, 0.4, 81);         // the pill drops from above
thump(E.stamp, 78, 44, 0.16, dB(-10), 82, 0.5);                        // the stamp: low, heavy, short
tick(E.stamp + 0.002, 1700, dB(-28), 0.4, 0.012);                      // its edge hitting the paper

// MORPH: one long downward whoosh as the page compresses, ticks as each element lands in its column
whoosh(E.exit, 0.55, 3000, 900, dB(-27), 0.5, 0.6, 91);
whoosh(E.morph, 1.05, 2600, 380, dB(-24), 0, 0, 92, 0.9);
Object.entries(delays).forEach(([k, d], j) => tick(E.travel + d + 0.62, 1300 + j * 90, dB(-36), -0.5 + j * 0.12, 0.025));

// DOCK: the camera pulls back (wide air), the rows shift (slide), the row seats (click), counters tick over
whoosh(E.dock - 0.05, 1.2, 500, 2200, dB(-25), -0.3, 0.3, 101, 0.6);
whoosh(E.shift - 0.05, 0.4, 1600, 700, dB(-31), 0, 0, 102);
{ const t = E.contact, rnd = mulberry32(103), hp = biquad('hp');
  add(t, Math.round(0.03 * SR), (i, tt) => hp(rnd() * 2 - 1, 2500, 0.8) * Math.exp(-tt / 0.004), dB(-17), 0);
  tick(t, 3400, dB(-24), 0, 0.01); thump(t, 160, 110, 0.04, dB(-21), 104, 0.2); }
for (let o = 0; o < 7; o++) tick(E.counters + o * 0.055 + 0.08, 2200 + o * 70, dB(-33), -0.6 + o * 0.15, 0.015);

// ---- 4. write the bed ---------------------------------------------------------------------------------
function writeWav(file, chans) {
  const n = chans[0].length, nc = chans.length, data = Buffer.alloc(n * nc * 4);
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) data.writeFloatLE(chans[c][i], (i * nc + c) * 4);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(nc, 22); h.writeUInt32LE(SR, 24);
  h.writeUInt32LE(SR * nc * 4, 28); h.writeUInt16LE(nc * 4, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}
let peak = 0; for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
if (peak > 0.9) { const g = 0.9 / peak; for (let i = 0; i < N; i++) { L[i] *= g; R[i] *= g; } }
fs.mkdirSync(AUDIO, { recursive: true });
writeWav(path.join(AUDIO, 'bed.wav'), [L, R]);
console.log(`bed: ${DUR}s, peak ${(20 * Math.log10(peak)).toFixed(1)} dBFS`);

// ---- 5. ffmpeg mix: voice on top, bed ducked ~10 dB under each spoken line, two-pass loudnorm to -14 LUFS ----
const VT = JSON.parse(fs.readFileSync(path.join(ROOT, 'vo_timings.json'), 'utf8'));
const lines = VT.lines.map((l, i) => ({ ...l, at: TL.vo[i] }));
const DUCK = 1 - dB(-10), A = 0.08, Rl = 0.25;
const duck = lines.map((l) => {
  const a = (l.at + l.speech_start - A - 0.02).toFixed(3), b = (l.at + l.speech_end + 0.06).toFixed(3);
  return `clip((t-${a})/${A},0,1)-clip((t-${b})/${Rl},0,1)`;
}).join('+');
const inputs = ['-i', path.join(AUDIO, 'bed.wav')];
const parts = [`[0:a]volume='1-${DUCK.toFixed(4)}*(${duck})':eval=frame[bed]`];
lines.forEach((l, i) => {
  inputs.push('-i', path.join(ROOT, l.file));
  // keep each clip to its speech (+120 ms of natural decay): drops trailing breaths and clicks, e.g. vo_03's at 5.40 s
  const keep = (l.speech_end + 0.12).toFixed(3), fo = (l.speech_end + 0.04).toFixed(3);
  parts.push(`[${i + 1}:a]aresample=${SR},aformat=channel_layouts=stereo,atrim=0:${keep},afade=t=out:st=${fo}:d=0.08,adelay=${Math.round(l.at * 1000)}|${Math.round(l.at * 1000)},apad[v${i}]`);
});
parts.push(`${lines.map((_, i) => `[v${i}]`).join('')}amix=inputs=${lines.length}:normalize=0[vo]`);
parts.push(`[vo]volume=1.0[vo2]`, `[bed][vo2]amix=inputs=2:normalize=0,atrim=0:${DUR}[pre]`);
const graph = parts.join(';');
const pre = path.join(AUDIO, 'premix.wav');
let r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', graph, '-map', '[pre]', '-ar', String(SR), '-c:a', 'pcm_f32le', pre], { encoding: 'utf8' });
if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
r = spawnSync('ffmpeg', ['-hide_banner', '-i', pre, '-af', 'loudnorm=I=-13.5:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], { encoding: 'utf8' });
const m = JSON.parse(r.stderr.slice(r.stderr.lastIndexOf('{'), r.stderr.lastIndexOf('}') + 1));
const ln = `loudnorm=I=-13.5:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', pre, '-af', `${ln},aresample=${SR},alimiter=limit=0.84:attack=2:release=50:level=false`, '-ar', String(SR), '-c:a', 'pcm_s24le', path.join(AUDIO, 'mix.wav')], { encoding: 'utf8' });
if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
r = spawnSync('ffmpeg', ['-hide_banner', '-i', path.join(AUDIO, 'mix.wav'), '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
const I = (r.stderr.match(/I:\s+(-?[\d.]+) LUFS/g) || []).pop(), TP = (r.stderr.match(/Peak:\s+(-?[\d.]+) dBFS/g) || []).pop();
console.log(`mix: audio/mix.wav  integrated ${I}  true peak ${TP}`);

// ---- 6. the audio check the brief asks for ----------------------------------------------------------
const beats = TL.beats, bnames = Object.keys(beats);
console.log('\nvoice timeline against the beats');
let ok = true;
lines.forEach((l, i) => {
  const s = l.at + l.speech_start, e = l.at + l.speech_end, beat = bnames.filter((b) => beats[b] <= s + 1e-6).pop();
  const next = lines[i + 1], gap = next ? next.at + next.speech_start - e : DUR - e;
  const cut = l.speech_end + 0.12 > l.duration + 1e-6 ? 'CUT OFF' : 'whole';
  if (gap < (next ? 0.3 : 1.0) || cut !== 'whole') ok = false;
  console.log(`  ${l.id}  ${s.toFixed(3)} - ${e.toFixed(3)}  in ${beat.padEnd(7)} ${next ? 'gap' : 'tail'} ${gap.toFixed(3)} s  ${cut}  "${l.text}"`);
});
const sync = [
  ['"missing" vs red pulse', TL.w.missing, E.resolve[3]],
  ['"Don\'t" vs pill stamp', TL.w.dont, E.stamp],
];
for (const [name, a, b] of sync) {
  const d = Math.abs(a - b) * 1000; if (d > 100) ok = false;
  console.log(`  sync ${name.padEnd(24)} word ${a.toFixed(3)}  picture ${b.toFixed(3)}  |Δ| ${d.toFixed(0)} ms`);
}
console.log(ok ? '  no overlaps, nothing cut off, sync points within 100 ms' : '  AUDIO CHECK FAILED');
if (!ok) process.exit(1);
