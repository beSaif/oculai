// Flags any run longer than 1.5 s where the picture barely changes (handheld drift alone doesn't count as "something happening").
import { execFileSync } from 'node:child_process';
const f = process.argv[2], w = 96, h = 54, n = w * h;
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', `scale=${w}:${h},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 28 });
const frames = raw.length / n, d = [];
for (let i = 1; i < frames; i++) { let s = 0; for (let k = 0; k < n; k++) s += Math.abs(raw[i * n + k] - raw[(i - 1) * n + k]); d.push(s / n); }
const thr = +(process.argv[3] || 0.9);
let run = 0, worst = [];
for (let i = 0; i < d.length; i++) { if (d[i] < thr) run++; else { if (run > 45) worst.push([(i - run) / 30, i / 30]); run = 0; } }
if (run > 45) worst.push([(d.length - run) / 30, d.length / 30]);
const secs = Array.from({ length: 30 }, (_, s) => (d.slice(s * 30, s * 30 + 30).reduce((a, b) => a + b, 0) / 30).toFixed(1));
console.log('mean diff per second:', secs.join(' '));
console.log(worst.length ? 'LOW-MOTION RUNS >1.5s: ' + worst.map(([a, b]) => `${a.toFixed(2)}-${b.toFixed(2)}`).join(', ') : 'no low-motion runs > 1.5 s at threshold ' + thr);
