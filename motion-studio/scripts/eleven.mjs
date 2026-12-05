// Minimal ElevenLabs client. The key is read from .env into memory only;
// it is never printed, logged or written anywhere.
import fs from 'node:fs';
const API = 'https://api.elevenlabs.io';
function key() {
  if (!process.env.ELEVENLABS_API_KEY) process.loadEnvFile(new URL('../.env', import.meta.url));
  const k = process.env.ELEVENLABS_API_KEY;
  if (!k) throw new Error('ELEVENLABS_API_KEY not set');
  return k;
}
export async function listDefaultVoices() {
  const out = [];
  let token = null;
  do {
    const q = new URLSearchParams({ voice_type: 'default', page_size: '100' });
    if (token) q.set('next_page_token', token);
    const r = await fetch(`${API}/v2/voices?${q}`, { headers: { 'xi-api-key': key() } });
    if (!r.ok) throw new Error(`voices ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const j = await r.json();
    out.push(...j.voices);
    token = j.has_more ? j.next_page_token : null;
  } while (token);
  return out;
}
export async function tts({ voice_id, text, model_id, voice_settings, seed, outFile }) {
  const q = new URLSearchParams({ output_format: 'mp3_44100_128' });
  const r = await fetch(`${API}/v1/text-to-speech/${voice_id}?${q}`, {
    method: 'POST',
    headers: { 'xi-api-key': key(), 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id, voice_settings, seed }),
  });
  if (!r.ok) throw new Error(`tts ${r.status}: ${(await r.text()).slice(0, 300)}`);
  fs.writeFileSync(outFile, Buffer.from(await r.arrayBuffer()));
}
