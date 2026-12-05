// Sound: every effect is synthesised here on the film's own timeline (timeline.json + the
// walk cycle from lib/film.js), voices are placed at their fitted times, room tone ducks 6 dB
// under dialogue, and the mix is normalised to -14 LUFS / -1 dBTP with ffmpeg loudnorm.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mulberry32 } from '../lib/motion.js';
import { setTimeline, footsteps } from '../lib/film.js';
const root = fileURLToPath(new URL('..', import.meta.url));
const T = JSON.parse(fs.readFileSync(root + 'timeline.json', 'utf8')); setTimeline(T);
const E = T.events, SR = 48000, N = Math.round(T.duration * SR);
const L = new Float32Array(N), R = new Float32Array(N);
const db = d => Math.pow(10, d / 20);
const rnd = mulberry32(2024); const noise = () => rnd() * 2 - 1;

// ---------------------------------------------------------------- tiny DSP kit
function add(buf, t0, gain = 1, pan = 0) { // mono buffer -> stereo bus, constant-power pan
  const s0 = Math.round(t0 * SR), gl = Math.cos((pan + 1) * Math.PI / 4) * gain, gr = Math.sin((pan + 1) * Math.PI / 4) * gain;
  for (let i = 0; i < buf.length; i++) { const k = s0 + i; if (k < 0 || k >= N) continue; L[k] += buf[i] * gl; R[k] += buf[i] * gr; }
}
const len = s => new Float32Array(Math.round(s * SR));
function biquad(buf, type, f, q = 0.707) { // RBJ cookbook
  const w = 2 * Math.PI * f / SR, a = Math.sin(w) / (2 * q), c = Math.cos(w);
  let b0, b1, b2, a0 = 1 + a, a1 = -2 * c, a2 = 1 - a;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
  else { b0 = a; b1 = 0; b2 = -a; } // band-pass
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const out = new Float32Array(buf.length);
  for (let i = 0; i < buf.length; i++) { const x = buf[i], y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; out[i] = y; x2 = x1; x1 = x; y2 = y1; y1 = y; }
  return out;
}
const env = (buf, fn) => { for (let i = 0; i < buf.length; i++) buf[i] *= fn(i / SR); return buf; };
const noiseBuf = s => { const b = len(s); for (let i = 0; i < b.length; i++) b[i] = noise(); return b; };
const sine = (s, f, ph = 0) => { const b = len(s); let p = ph; for (let i = 0; i < b.length; i++) { const fr = typeof f === 'function' ? f(i / SR) : f; p += 2 * Math.PI * fr / SR; b[i] = Math.sin(p); } return b; };
const mix = (...bs) => { const o = len(Math.max(...bs.map(b => b.length)) / SR); for (const b of bs) for (let i = 0; i < b.length; i++) o[i] += b[i]; return o; };
const scale = (b, g) => { for (let i = 0; i < b.length; i++) b[i] *= g; return b; };
const exp = (d) => t => Math.exp(-t / d);
const att = (a, d) => t => (t < a ? t / a : Math.exp(-(t - a) / d));

// ---------------------------------------------------------------- sound recipes
const footstep = (heel = 1) => mix(env(sine(0.12, t => 95 - 300 * t), exp(0.025)), scale(env(biquad(noiseBuf(0.08), 'bp', 1800, 1.2), exp(0.012)), 0.6 * heel));
const paperTap = () => mix(scale(env(biquad(noiseBuf(0.09), 'bp', 2600, 1.4), exp(0.018)), 1), scale(env(sine(0.06, 300), exp(0.01)), 0.25));
const rustle = (s) => { const b = biquad(noiseBuf(s), 'bp', 3500, 0.9); const r2 = mulberry32(5); let a = 0; return env(b, t => { a = 0.97 * a + 0.03 * (r2() > 0.92 ? 1 : 0); return a * 2.2 * Math.min(1, t / 0.05, (s - t) / 0.08); }); };
const swish = (s = 0.18) => env(biquad(noiseBuf(s), 'hp', 3000), t => Math.sin(Math.PI * Math.min(1, t / s)) ** 2);
const whoosh = (s, f0, f1) => { const b = noiseBuf(s), o = len(s); let lo = 0, w; // swept low-pass
  for (let i = 0; i < b.length; i++) { const t = i / SR, f = f0 * Math.pow(f1 / f0, t / s); w = 1 - Math.exp(-2 * Math.PI * f / SR); lo += w * (b[i] - lo); o[i] = lo * Math.sin(Math.PI * t / s) ** 1.5; } return o; };
const rimPing = () => mix(...[[1180, 0.9, 1], [2790, 0.55, 0.6], [4630, 0.35, 0.4], [6410, 0.22, 0.25]].map(([f, d, a]) => scale(env(sine(1.2, f), att(0.002, d)), a)), scale(env(biquad(noiseBuf(0.05), 'bp', 4000, 2), exp(0.01)), 0.8));
const knock = () => mix(env(sine(0.18, t => 210 - 200 * t), exp(0.04)), scale(env(biquad(noiseBuf(0.05), 'bp', 900, 1.5), exp(0.012)), 0.8));
const thump = () => mix(env(sine(0.7, t => 46 + 70 * Math.exp(-t * 18)), att(0.004, 0.22)), scale(env(biquad(noiseBuf(0.35), 'lp', 380), att(0.002, 0.07)), 1.4), scale(env(biquad(noiseBuf(0.2), 'bp', 2200, 0.8), exp(0.035)), 0.5));
const clink = () => mix(...[[2380, 0.09], [3910, 0.06], [5620, 0.04]].map(([f, d]) => env(sine(0.3, f), att(0.001, d))));
const stampThunk = () => mix(env(sine(0.25, t => 140 - 220 * t), att(0.002, 0.05)), scale(env(biquad(noiseBuf(0.06), 'bp', 1500, 1), exp(0.01)), 0.7));
const chime = () => mix(...[[880, 1.6, 1], [1318.5, 1.2, 0.5], [1760, 0.9, 0.35], [2637, 0.6, 0.18]].map(([f, d, a]) => scale(env(sine(2.6, f), att(0.012, d)), a)));

// ---------------------------------------------------------------- the timeline
const lines = Object.values(T.lines);
const dialogue = t => lines.some(l => t > l.at - 0.08 && t < l.at + l.dur + 0.12);
// room tone: brown-ish rumble + HVAC hum + air; ducked 6 dB under dialogue (80 ms ramps); out by the eye
{
  const b = biquad(biquad(noiseBuf(T.duration), 'lp', 320), 'lp', 320), air = biquad(noiseBuf(T.duration), 'hp', 2500);
  let duck = 1;
  for (let i = 0; i < N; i++) {
    const t = i / SR, target = dialogue(t) ? db(-6) : 1;
    duck += (target - duck) * (1 - Math.exp(-1 / (0.08 * SR)));
    const scene = t < 24.3 ? 1 : t < 25.9 ? 1 - (t - 24.3) / 1.6 : t < 26.0 ? 0 : 0.35;
    const hum = Math.sin(2 * Math.PI * 60 * t) * 0.35 + Math.sin(2 * Math.PI * 120 * t) * 0.15;
    const v = (b[i] * 2.6 + hum * 0.02 + air[i] * 0.012) * db(-38) * duck * scene;
    L[i] += v; R[i] += v * 0.96;
  }
}
// footsteps (Dana's walk + her entrance/exit at Milo's desk), panned with her
footsteps().forEach((t, k) => add(footstep(k % 2 ? 0.8 : 1), t, db(t < 2 ? -24 : -21), t > 13 ? 0.35 : -0.15 + (t / 4.5) * 0.3));
add(rustle(4.3), 0.02, db(-30), 0); // the stack shuffling while she walks
// snap out + stamp
add(whoosh(0.32, 300, 4000), E.snapOut - 0.12, db(-22));
add(stampThunk(), E.stamp, db(-16));
// Greg's game
const throwsAt = [E.swish - 0.4, E.toss2, E.bankToss, E.rimToss + 0.22];
for (const r of throwsAt) add(swish(0.12), r - 0.05, db(-31), 0.4); // arm flick
for (const r of [E.swish - 0.4, E.toss2]) { add(swish(0.2), r + 0.36, db(-22), 0.05); add(paperTap(), r + 0.66, db(-25), 0.05); }
add(knock(), E.bank, db(-20), 0.05);
add(paperTap(), E.bankLand, db(-18), -0.4);
add(whoosh(0.3, 400, 3000), E.bank - 0.2, db(-26));                       // camera swings back
add(whoosh(0.26, 400, 3000), T.lines.greg.at - 0.14, db(-28));            // punch to Greg
add(rimPing(), E.rim, db(-13), -0.05);
add(whoosh(0.22, 600, 5000), E.rim - 0.1, db(-27));                       // snap zoom on the rim
add(paperTap(), E.rim + 0.62, db(-24), 0.2); add(paperTap(), E.rim + 0.8, db(-31), 0.25);
// whips
add(whoosh(0.42, 250, 6000), E.whip1 - 0.08, db(-15), -0.3);
add(whoosh(0.46, 250, 6000), E.whip2 - 0.08, db(-15), -0.4);
// slam
add(thump(), E.slam, db(-6), 0.15);
add(rustle(0.35), E.slam, db(-20), 0.15);
add(clink(), E.slam + 0.26, db(-17), -0.35); add(clink(), E.slam + 0.33, db(-27), -0.35);
add(paperTap(), E.slam + 0.18, db(-30), -0.6); // pen cup rattle
// the falling sheet, the tidy
add(rustle(1.0), E.sheet, db(-28), 0.3); add(paperTap(), E.sheetLand, db(-30), 0.4);
add(paperTap(), E.tidy + 0.18, db(-24), 0.25); add(paperTap(), E.tidy + 0.3, db(-27), 0.25);
// quiet rising tone under the push-in (after the last line: no music under dialogue)
{
  const s = 24.0 - E.pushStart, b = len(s), r2 = mulberry32(9);
  let p1 = 0, p2 = 0;
  for (let i = 0; i < b.length; i++) { const t = i / SR, u = t / s, f = 196 * Math.pow(1.5, u); p1 += 2 * Math.PI * f / SR; p2 += 2 * Math.PI * f * 1.5 / SR;
    b[i] = (Math.sin(p1) + 0.5 * Math.sin(p2)) * (0.15 + 0.85 * u * u) * Math.min(1, t / 1.5) * (1 + 0.15 * Math.sin(2 * Math.PI * 4.5 * t)); }
  add(b, E.pushStart, db(-35));
}
// riser into the eye, hard cut to silence just before the iris
{
  const s = 25.92 - 24.0, n = noiseBuf(s), o = len(s); let lo = 0, ph = 0;
  for (let i = 0; i < o.length; i++) { const t = i / SR, u = t / s, f = 300 * Math.pow(20, u * u), w = 1 - Math.exp(-2 * Math.PI * f / SR); lo += w * (n[i] - lo);
    ph += 2 * Math.PI * (180 * Math.pow(6, u * u)) / SR; o[i] = (lo * 0.9 + Math.sin(ph) * 0.35) * Math.pow(u, 1.8) * (u > 0.995 ? (1 - u) / 0.005 : 1); }
  add(o, 24.0, db(-13));
}
add(chime(), E.iris + 0.02, db(-17), 0);
add(whoosh(0.25, 500, 4000), E.pan - 0.08, db(-30));
add(stampThunk(), E.endCard + 0.06, db(-20)); // the logo stamps down, softly

// ---------------------------------------------------------------- voices + write
const fx = { L: Float32Array.from(L), R: Float32Array.from(R) };
for (const [id, l] of Object.entries(T.lines)) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', `${root}audio/voice/${id}.wav`, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-']);
  const v = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
  if (l.at + v.length / SR > T.scenes.find(s => l.at >= s.start && l.at < s.end).end) throw new Error(`${id} runs over a cut`);
  add(v, l.at, db(-1), id === 'greg' ? 0.15 : id === 'dana' ? -0.1 : 0);
}
function wav(path, chans) {
  const n = chans[0].length, data = Buffer.alloc(n * chans.length * 4);
  for (let i = 0; i < n; i++) chans.forEach((c, k) => data.writeFloatLE(c[i], (i * chans.length + k) * 4));
  const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(3, 20); h.writeUInt16LE(chans.length, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 4 * chans.length, 28); h.writeUInt16LE(4 * chans.length, 32); h.writeUInt16LE(32, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40); fs.writeFileSync(path, Buffer.concat([h, data]));
}
fs.mkdirSync(root + 'audio/stems', { recursive: true });
wav(root + 'audio/stems/sfx.wav', [fx.L, fx.R]);
wav(root + 'audio/premix.wav', [L, R]);
// two-pass loudnorm to -14 LUFS integrated, -1 dBTP
let st; try { st = execFileSync('sh', ['-c', `ffmpeg -hide_banner -i "${root}audio/premix.wav" -af loudnorm=I=-14:TP=-1:LRA=11:print_format=json -f null - 2>&1`]).toString(); } catch (e) { st = e.stdout.toString(); }
const j = JSON.parse(st.slice(st.lastIndexOf('{'), st.lastIndexOf('}') + 1));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', root + 'audio/premix.wav', '-af',
  `loudnorm=I=-14:TP=-1:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,alimiter=limit=0.84:attack=1:release=40:level=disabled`,
  '-ar', '48000', '-c:a', 'pcm_s16le', '-t', String(T.duration), root + 'audio/mix.wav']);
let chk; try { chk = execFileSync('sh', ['-c', `ffmpeg -hide_banner -i "${root}audio/mix.wav" -af loudnorm=print_format=json -f null - 2>&1`]).toString(); } catch (e) { chk = e.stdout.toString(); }
const k = JSON.parse(chk.slice(chk.lastIndexOf('{'), chk.lastIndexOf('}') + 1));
console.log(`premix ${j.input_i} LUFS -> mix ${k.input_i} LUFS, true peak ${k.input_tp} dBTP, footsteps ${footsteps().length}`);
