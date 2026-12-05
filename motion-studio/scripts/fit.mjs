// Fits the brief's beat sheet to the measured voice lines and writes timeline.json.
// Rules (from the brief): total 30.0 s; a line never crosses a cut; 0.4 s of silence after
// each punchline before the next cut or line; scene boundaries land on whole frames.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const FPS = 30, f = s => Math.round(s * FPS) / FPS, floorF = s => Math.floor(s * FPS) / FPS;
const V = JSON.parse(fs.readFileSync(root + 'audio/env/voices.json', 'utf8'));
const D = V.dana.duration, G = V.greg.duration, M = V.milo.duration;
const PUNCH = 0.4, LEAD = 0.25, GAP = 0.2;
// Greg's office must end at 11.0 (Dana's look-to-lens beat is fixed at 11-13).
const s3end = 11.0;
const s3 = floorF(s3end - PUNCH - G - GAP - D - LEAD); // latest start that fits both lines
if (s3 < 4.2) throw new Error(`lines too long for scene 3: would start at ${s3}`);
const danaAt = +(s3 + LEAD).toFixed(3);
const gregAt = +(danaAt + D + GAP).toFixed(3);
const slam = 13.75;
const miloAt = 14.55;
if (miloAt + M + PUNCH > 18.5) throw new Error('milo line runs over the push-in cut');
const scenes = [
  { id: 's1_hook', start: 0.0, end: 2.0 },
  { id: 's2_walk', start: 2.0, end: s3 },
  { id: 's3_greg', start: s3, end: s3end },
  { id: 's4_dana_look', start: 11.0, end: 13.0 },
  { id: 's5_milo', start: 13.0, end: 18.5 },
  { id: 's6_pushin', start: 18.5, end: 24.0 },
  { id: 's7_eye', start: 24.0, end: 26.0 },
  { id: 's8_reveal', start: 26.0, end: 30.0 },
].map(s => ({ ...s, start: f(s.start), end: f(s.end) }));
const rim = +(gregAt + G - 0.04).toFixed(3); // ball clangs off the rim right on "busy"
const T = {
  fps: FPS, duration: 30.0, scenes,
  lines: {
    dana: { at: danaAt, dur: D, speaker: 'DANA' },
    greg: { at: gregAt, dur: G, speaker: 'GREG' },
    milo: { at: miloAt, dur: M, speaker: 'MILO' },
  },
  walk: { start: 0.0, stop: s3 - 0.18, period: 0.5, startX: 0, endX: 2250 },
  events: {
    snapOut: 0.72, stamp: 0.72, swish: s3 + 0.42, toss2: danaAt + 1.6,
    bankToss: +(danaAt + 2.85).toFixed(3), bank: +(danaAt + 2.85 + 0.38).toFixed(3), bankLand: +(danaAt + 2.85 + 0.38 + 0.55).toFixed(3),
    sheet: 15.35, sheetLand: 16.35, pushStart: 17.7,
    rimToss: rim - 0.62, rim, whip1: 11.0, lensLook: 11.45, slowBlink: 12.15,
    whip2: 13.0, lowerThirdIn: 13.32, lowerThirdOut: 16.3, danaIn: 13.34, slam,
    tidy: 17.25, twitch1: 19.55, twitch2: 20.05, well: 20.6, tear: 21.7, lens2: 22.35,
    eyeZoom: 24.0, iris: 26.04, pan: 26.95, endCard: 28.8,
  },
};
fs.writeFileSync(root + 'timeline.json', JSON.stringify(T, null, 2));
console.log(scenes.map(s => `${s.id} ${s.start.toFixed(2)}-${s.end.toFixed(2)}`).join('\n'));
console.log('dana', danaAt, '->', (danaAt + D).toFixed(2), '| greg', gregAt, '->', (gregAt + G).toFixed(2), '| rim', rim, '| milo', miloAt, '->', (miloAt + M).toFixed(2));
