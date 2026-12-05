// Frame-exact renderer. Drives index.html's seek(t) with Playwright, pipes JPEG frames into
// ffmpeg, encodes one file per scene, concatenates, and muxes the audio mix if present.
//   node render.mjs                     full 1080p -> final.mp4
//   node render.mjs --scale 0.25 --out build/animatic.mp4 --audio build/voices_scratch.wav
//   node render.mjs --scenes s5_milo,s6_pushin   (re-encode only those scenes, then concat)
import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { serve, ROOT } from './scripts/serve.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const scale = +arg('scale', 1), out = arg('out', 'final.mp4'), audio = arg('audio', 'audio/mix.wav');
const only = arg('scenes', null)?.split(','), workers = +arg('workers', 4), q = +arg('jpeg', 0.95);
const T = JSON.parse(fs.readFileSync(ROOT + 'timeline.json', 'utf8'));
const tag = scale === 1 ? 'full' : `s${scale}`;
const sceneDir = `${ROOT}build/scenes_${tag}`; fs.mkdirSync(sceneDir, { recursive: true });
const { srv, url } = await serve();
const browser = await chromium.launch();
const W = Math.round(1920 * scale), H = Math.round(1080 * scale);

async function renderScene(sc) {
  const pg = await browser.newPage({ viewport: { width: W, height: H } });
  pg.on('pageerror', e => console.error('PAGE ERROR', e.message));
  await pg.goto(`${url}/index.html?scale=${scale}`); await pg.evaluate(() => window.ready);
  const f0 = Math.round(sc.start * T.fps), f1 = Math.round(sc.end * T.fps);
  const file = `${sceneDir}/${sc.id}.mp4`;
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(T.fps), '-c:v', 'mjpeg', '-i', '-',
    '-vf', 'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:v', 'libx264', '-preset', scale === 1 ? 'slow' : 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', String(T.fps), '-g', '30', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res, rej) => ff.on('close', c => c === 0 ? res() : rej(new Error(`ffmpeg ${sc.id} exit ${c}`))));
  const t0 = Date.now();
  for (let f = f0; f < f1; f++) {
    const b64 = await pg.evaluate(([t, q]) => { window.seek(t); return document.getElementById('film').toDataURL('image/jpeg', q).slice(23); }, [f / T.fps, q]);
    if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await done; await pg.close();
  console.log(`${sc.id}: frames ${f0}-${f1 - 1} (${f1 - f0}) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
const todo = T.scenes.filter(s => !only || only.includes(s.id));
const queue = [...todo];
await Promise.all(Array.from({ length: Math.min(workers, queue.length) }, async () => { while (queue.length) await renderScene(queue.shift()); }));
await browser.close(); srv.close();

// concat every scene (in order) into one picture track, then mux
const list = `${sceneDir}/list.txt`;
fs.writeFileSync(list, T.scenes.map(s => `file '${sceneDir}/${s.id}.mp4'`).join('\n'));
const video = `${ROOT}build/video_${tag}.mp4`;
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', video]);
const outPath = out.startsWith('/') ? out : ROOT + out;
if (fs.existsSync(ROOT + audio) || fs.existsSync(audio)) {
  const a = fs.existsSync(ROOT + audio) ? ROOT + audio : audio;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', video, '-i', a, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-t', String(T.duration), '-movflags', '+faststart', outPath]);
} else fs.copyFileSync(video, outPath);
const dur = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', outPath]).toString().trim();
const frames = execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', outPath]).toString().trim();
console.log(`wrote ${out}: ${dur}s, ${frames} frames`);
