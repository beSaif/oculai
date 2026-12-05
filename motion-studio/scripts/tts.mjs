// Generates voice lines with ElevenLabs, caching every take in audio/voice/.
// A line is regenerated only if its request changed (text/voice/model/settings/seed)
// or a retake is explicitly requested with --retake <id>. Hard cap: 3 takes per line.
// Usage: node scripts/tts.mjs [--retake dana] [--select dana=2]
import fs from 'node:fs';
import crypto from 'node:crypto';
import { tts } from './eleven.mjs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const cfg = JSON.parse(fs.readFileSync(root + 'lines.json', 'utf8'));
const dir = root + 'audio/voice/';
const manPath = dir + 'manifest.json';
const man = fs.existsSync(manPath) ? JSON.parse(fs.readFileSync(manPath, 'utf8')) : {};
const args = process.argv.slice(2);
const retake = new Set(); const select = {};
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--retake') retake.add(args[++i]);
  if (args[i] === '--select') { const [k, v] = args[++i].split('='); select[k] = +v; }
}
const MAX = 3;
for (const [id, L] of Object.entries(cfg.lines)) {
  const req = { voice_id: L.voice_id, text: L.text, model_id: cfg.model_id, voice_settings: L.voice_settings, seed: L.seed };
  const hash = crypto.createHash('sha1').update(JSON.stringify(req)).digest('hex').slice(0, 12);
  const m = (man[id] ||= { takes: [], selected: null });
  if (select[id]) { m.selected = select[id]; console.log(`${id}: selected take ${select[id]}`); continue; }
  const cached = m.takes.find(t => t.hash === hash);
  if (cached && !retake.has(id)) { console.log(`${id}: cached take ${cached.n} (${cached.file})`); if (!m.selected) m.selected = cached.n; continue; }
  if (m.takes.length >= MAX) { console.log(`${id}: take budget exhausted (${MAX}); keeping take ${m.selected}`); continue; }
  const n = m.takes.length + 1;
  const file = `${id}_t${n}.mp3`;
  // retakes of an unchanged request vary the seed so the take actually differs
  const r = { ...req, seed: req.seed + (cached ? n * 101 : 0), outFile: dir + file };
  await tts(r);
  m.takes.push({ n, file, hash, seed: r.seed, text: L.text, voice: L.voice_name, model: cfg.model_id, settings: L.voice_settings, at: new Date().toISOString() });
  m.selected = n;
  console.log(`${id}: generated take ${n} -> ${file}`);
}
fs.writeFileSync(manPath, JSON.stringify(man, null, 2));
