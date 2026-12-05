// node tools/pops.js video.mp4 -> flags frames whose change from the previous frame spikes far above the local motion
import { spawnSync } from 'node:child_process';
const W = 192, H = 108;
const r = spawnSync('ffmpeg', ['-v', 'error', '-i', process.argv[2], '-vf', `scale=${W}:${H},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
const buf = r.stdout, N = buf.length / (W * H), df = [];
for (let f = 1; f < N; f++) { let s = 0; const a = (f - 1) * W * H, b = f * W * H; for (let i = 0; i < W * H; i++) s += Math.abs(buf[b + i] - buf[a + i]); df.push(s / (W * H)); }
let mx = 0, mi = 0;
df.forEach((v, i) => {
  const win = df.slice(Math.max(0, i - 4), i + 5).filter((_, j) => j !== Math.min(4, i)).sort((x, y) => x - y);
  const med = win[Math.floor(win.length / 2)];
  if (v > 0.8 && v > 2.5 * Math.max(med, 0.12)) console.log(`pop t=${((i + 1) / 60).toFixed(3)}  diff ${v.toFixed(2)}  local ${med.toFixed(2)}`);
  if (v > mx) { mx = v; mi = i; }
});
console.log(`frames ${N}, max diff ${mx.toFixed(2)} at t=${((mi + 1) / 60).toFixed(3)}`);
