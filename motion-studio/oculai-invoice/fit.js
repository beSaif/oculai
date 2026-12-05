// fit.js: lock picture to voice. Reads vo_timings.json (measured by voice.js), places each clip, derives the beat
// boundaries and every word-level sync time, and rewrites the /*TIMELINE*/ block in index.html.
//
//   node fit.js          rewrite the timeline and print the check table
//
// Placement rules (from the brief): each line starts near its target time; beats may move by up to 0.5 s from the
// brief's boundaries; at least 0.3 s of silence between lines; 1 s of clean tail; runtime at most 22 s.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const T = JSON.parse(fs.readFileSync(path.join(ROOT, 'vo_timings.json'), 'utf8'));
const L = Object.fromEntries(T.lines.map((l) => [l.id, l]));
const word = (id, w, k = 'start', nth = 0) => {
  const hits = L[id].words.filter((x) => x.word.toLowerCase().replace(/[’']/g, "'") === w.toLowerCase());
  if (!hits[nth]) throw new Error(`${id}: word "${w}" #${nth} not found`);
  return hits[nth][k];
};

// clip start times. vo_02 starts early (2.34 vs 2.8) so that "every column" lands while the column guides draw and the
// line still ends before the judge beat; vo_04 starts late (12.15 vs 11.8) so that "Don't pay" lands on the stamp
// after the risk count, with 0.3 s+ of air after "missing".
const START = { vo_01: 0.30, vo_02: 2.34, vo_03: 6.80, vo_04: 12.15, vo_05: 15.30 };
const at = (id, w, k, nth) => +(START[id] + word(id, w, k, nth)).toFixed(3);

const w = {
  lands: at('vo_01', 'lands'), desk: at('vo_01', 'desk'),
  reads: at('vo_02', 'reads'), field: at('vo_02', 'field'), column: at('vo_02', 'column'),
  hardware: at('vo_02', 'hardware'), own: at('vo_02', 'own'),
  apertus: at('vo_03', 'apertus'), document: at('vo_03', 'document'), vendor: at('vo_03', 'vendor'),
  fine1: at('vo_03', 'fine', 'start', 0), iban: at('vo_03', 'iban'), fine2: at('vo_03', 'fine', 'start', 1),
  fine2end: at('vo_03', 'fine', 'end', 1), total: at('vo_03', 'total'), missing: at('vo_03', 'missing'),
  risk: at('vo_04', 'risk'), fiftytwo: at('vo_04', 'fifty-two'), fiftytwoEnd: at('vo_04', 'fifty-two', 'end'),
  dont: at('vo_04', "don't"),
  one: at('vo_05', 'one'), decision: at('vo_05', 'decision'), filed: at('vo_05', 'filed'),
  where: at('vo_05', 'where'), works: at('vo_05', 'works'),
  end5: +(START.vo_05 + L.vo_05.speech_end).toFixed(3),
};
const beats = {
  arrive: 0,
  read: +(START.vo_02 - 0.04).toFixed(2),          // the label arrives just ahead of "Oculai reads it"
  judge: +(START.vo_03 - 0.10).toFixed(2),
  verdict: +(START.vo_04 - 0.20).toFixed(2),        // the bar starts filling as "Risk" is said
  morph: +(START.vo_04 + L.vo_04.speech_end + 0.11).toFixed(2), // the page moves once "pay" is out
  dock: +(START.vo_05 + 1.20).toFixed(2),           // the pull-back starts just after "filed"
};
const duration = 20;
const TL = { duration, vo: Object.values(START), beats, w };

// ---- checks
const brief = { arrive: 0, read: 2.5, judge: 6.5, verdict: 11.5, morph: 14, dock: 17 };
const rows = []; let ok = true;
for (const k of Object.keys(brief)) {
  const d = beats[k] - brief[k];
  if (Math.abs(d) > 0.5 + 1e-9) ok = false;
  rows.push(`beat ${k.padEnd(8)} ${beats[k].toFixed(2).padStart(6)}  (brief ${brief[k].toFixed(1)}, ${d >= 0 ? '+' : ''}${d.toFixed(2)})`);
}
const ids = Object.keys(START);
ids.forEach((id, i) => {
  const s = START[id], e = s + L[id].speech_end;
  const gap = i < ids.length - 1 ? START[ids[i + 1]] - e : duration - e;
  if (gap < (i < ids.length - 1 ? 0.3 : 1.0)) ok = false;
  rows.push(`${id}  ${s.toFixed(2)}-${e.toFixed(3)}  (target ${L[id].target}, ${i < ids.length - 1 ? 'gap' : 'tail'} ${gap.toFixed(3)} s)`);
});
if (duration > 22) ok = false;

const file = path.join(ROOT, 'index.html');
const html = fs.readFileSync(file, 'utf8');
const a = html.indexOf('/*TIMELINE*/'), b = html.indexOf('/*END TIMELINE*/');
if (a < 0 || b < 0) throw new Error('TIMELINE markers not found in index.html');
const next = html.slice(0, a) + '/*TIMELINE*/\nconst TL = ' + JSON.stringify(TL) + ';\n' + html.slice(b);
fs.writeFileSync(file, next);
fs.writeFileSync(path.join(ROOT, 'timeline.json'), JSON.stringify(TL, null, 2));
console.log(rows.join('\n'));
console.log(`"missing" ${w.missing}  ·  "Don't" ${w.dont}  ·  ${ok ? 'all placement rules hold' : 'PLACEMENT RULE BROKEN'}`);
if (!ok) process.exit(1);
