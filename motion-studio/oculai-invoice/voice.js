// voice.js: narration via ElevenLabs text-to-speech (POST /v1/text-to-speech/{voice_id}/with-timestamps).
//
//   node voice.js                 generate any line whose text/voice/settings changed, then measure all
//   node voice.js --retake 3      force a new take of line 3 (the old take is kept as vo_03.take1.mp3 ...)
//
// The key is read from .env (this folder, else the parent folder) into memory only. It is never printed,
// logged or written anywhere. Every take is cached by a hash of (model, voice, settings, text): a line whose
// text and voice are unchanged is never sent again.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const AUDIO = path.join(ROOT, 'audio');
const API = 'https://api.elevenlabs.io';

// ---- the script: edit here --------------------------------------------------------------------------
export const VOICE = {
  voice_id: 'SAz9YHcvj6GT2YYXdXww', // "River": stock voice, labels: calm, neutral, informative, american
  model_id: 'eleven_multilingual_v2',
  voice_settings: { stability: 0.62, similarity_boost: 0.75, style: 0.0, use_speaker_boost: true, speed: 0.97 },
};
export const LINES = [
  { id: 'vo_01', at: 0.3, text: 'An invoice lands on your desk.' },
  { id: 'vo_02', at: 2.8, text: 'Oculai reads it: every field, every column, on your own hardware.' },
  { id: 'vo_03', at: 6.8, text: 'Apertus checks it against the document. Vendor, fine. IBAN, fine. Total... missing.' },
  { id: 'vo_04', at: 11.8, text: "Risk fifty-two. Don't pay." },
  { id: 'vo_05', at: 15.0, text: 'One decision, filed where your team works.' },
];
// -----------------------------------------------------------------------------------------------------

function apiKey() {
  if (!process.env.ELEVENLABS_API_KEY) {
    for (const p of [path.join(ROOT, '.env'), path.join(ROOT, '..', '.env')]) {
      if (fs.existsSync(p)) { process.loadEnvFile(p); break; }
    }
  }
  const k = process.env.ELEVENLABS_API_KEY;
  if (!k) throw new Error('ELEVENLABS_API_KEY is not set in .env');
  return k;
}

const hashOf = (line) => crypto.createHash('sha256')
  .update(JSON.stringify({ m: VOICE.model_id, v: VOICE.voice_id, s: VOICE.voice_settings, t: line.text }))
  .digest('hex').slice(0, 16);

async function synth(line, i, seed) {
  const q = new URLSearchParams({ output_format: 'mp3_44100_128' });
  const body = {
    text: line.text, model_id: VOICE.model_id, voice_settings: VOICE.voice_settings, seed,
    previous_text: i > 0 ? LINES[i - 1].text : undefined,
    next_text: i < LINES.length - 1 ? LINES[i + 1].text : undefined,
  };
  const r = await fetch(`${API}/v1/text-to-speech/${VOICE.voice_id}/with-timestamps?${q}`, {
    method: 'POST',
    headers: { 'xi-api-key': apiKey(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    // Stop and report; never fall back to a silent or placeholder track.
    throw new Error(`ElevenLabs ${r.status} for ${line.id}: ${(await r.text()).slice(0, 400)}`);
  }
  return r.json();
}

// character alignment -> words with start/end seconds
function words(al) {
  const out = []; let cur = null;
  al.characters.forEach((ch, k) => {
    const isWord = /[\p{L}\p{N}'’-]/u.test(ch);
    if (isWord) {
      if (!cur) cur = { word: '', start: al.character_start_times_seconds[k], end: 0 };
      cur.word += ch; cur.end = al.character_end_times_seconds[k];
    } else if (cur) { out.push(cur); cur = null; }
  });
  if (cur) out.push(cur);
  return out;
}

function silenceRuns(file) {
  const res = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'silencedetect=n=-45dB:d=0.05', '-f', 'null', '-'], { encoding: 'utf8' });
  const st = [...res.stderr.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
  const en = [...res.stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  return { st, en };
}

async function main() {
  fs.mkdirSync(AUDIO, { recursive: true });
  const manPath = path.join(AUDIO, 'vo_cache.json');
  const man = fs.existsSync(manPath) ? JSON.parse(fs.readFileSync(manPath, 'utf8')) : {};
  const retake = process.argv.includes('--retake') ? process.argv[process.argv.indexOf('--retake') + 1] : null;
  let calls = 0;

  for (const [i, line] of LINES.entries()) {
    const h = hashOf(line);
    const mp3 = path.join(AUDIO, `${line.id}.mp3`);
    const alPath = path.join(AUDIO, `${line.id}.align.json`);
    const entry = man[line.id];
    const wantRetake = retake && (retake === line.id || `vo_0${retake}` === line.id);
    if (entry && entry.hash === h && fs.existsSync(mp3) && !wantRetake) { console.log(`${line.id}: cached`); continue; }
    const takes = entry && entry.hash === h ? entry.takes : 0;
    if (takes >= 3) throw new Error(`${line.id}: already 3 takes of this text; edit the line instead`);
    if (wantRetake && fs.existsSync(mp3)) fs.copyFileSync(mp3, path.join(AUDIO, `${line.id}.take${takes}.mp3`));
    const seed = 2026 + i * 101 + takes * 7;
    console.log(`${line.id}: generating take ${takes + 1}`);
    const j = await synth(line, i, seed); calls++;
    fs.writeFileSync(mp3, Buffer.from(j.audio_base64, 'base64'));
    fs.writeFileSync(alPath, JSON.stringify({ alignment: j.alignment, normalized_alignment: j.normalized_alignment }));
    man[line.id] = { hash: h, takes: takes + 1, seed, text: line.text, voice_id: VOICE.voice_id, model_id: VOICE.model_id };
    fs.writeFileSync(manPath, JSON.stringify(man, null, 2));
  }

  // measure every clip with ffprobe + silencedetect, and keep the word timings
  const timings = { voice_id: VOICE.voice_id, model_id: VOICE.model_id, lines: [] };
  for (const line of LINES) {
    const mp3 = path.join(AUDIO, `${line.id}.mp3`);
    const duration = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp3]).toString().trim();
    const { st, en } = silenceRuns(mp3);
    // leading silence ends at the first silence_end if the file starts silent; trailing silence starts at the last silence_start
    const al = JSON.parse(fs.readFileSync(path.join(AUDIO, `${line.id}.align.json`), 'utf8'));
    const ws = words(al.alignment);
    // leading silence ends at the first silence_end if the file starts silent
    const speechStart = (st.length && st[0] < 0.02 && en.length) ? en[0] : 0;
    // speech ends at the first silence that starts after the last word; anything after it (breath, click) is tail
    const lastWord = ws[ws.length - 1].end;
    const after = st.filter((x) => x > lastWord - 0.1);
    const speechEnd = after.length ? after[0] : duration;
    timings.lines.push({
      id: line.id, file: `audio/${line.id}.mp3`, text: line.text, target: line.at,
      duration: +duration.toFixed(3), speech_start: +speechStart.toFixed(3), speech_end: +speechEnd.toFixed(3),
      words: ws.map((w) => ({ ...w, start: +w.start.toFixed(3), end: +w.end.toFixed(3) })),
    });
  }
  fs.writeFileSync(path.join(ROOT, 'vo_timings.json'), JSON.stringify(timings, null, 2));
  console.log(`ElevenLabs calls this run: ${calls}`);
  for (const l of timings.lines) console.log(`${l.id}  dur ${l.duration}s  speech ${l.speech_start}-${l.speech_end}  "${l.text}"`);
}
main().catch((e) => { console.error(String(e.message || e)); process.exit(1); });
