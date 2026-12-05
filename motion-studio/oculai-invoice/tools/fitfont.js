import { chromium } from 'playwright';
import { serve } from './serve.js';
const REF = [["CHF 1'485.29",86.5],['High amount',63.5],['All checks pass',88.5],['Pay#pill',20.5],['78',14.5],['400#badge',21,true],['400#badgeS',21],['Pay#tab',22],['168',21],['Overview',57.5],['Settings',50],['On-prem \u00b7 Apertus-8B-Artifi\u2026',159.5],['Change in Settings',107],['Don\u2019t pay#pill',52.5]];
const s = await serve(); const b = await chromium.launch(); const p = await b.newPage();
await p.goto(s.url + '/index.html'); await p.waitForFunction(() => window.READY);
const res = await p.evaluate((REF) => {
  const c = document.createElement('canvas').getContext('2d'); const out = [];
  for (const [s0, w, mono] of REF) {
    const s = s0.split('#')[0]; let best = [];
    for (const wt of mono ? [400, 500] : [400, 500, 600]) for (let px = 11; px <= 30; px += 0.5) {
      c.font = `${wt} ${px}px ${mono ? 'PlexMono' : 'Plex'}`; const m = c.measureText(s);
      const ink = m.actualBoundingBoxRight + m.actualBoundingBoxLeft; best.push([Math.abs(ink - w), wt, px, ink.toFixed(1)]);
    }
    best.sort((a, b) => a[0] - b[0]); out.push(s0 + ' => ' + best.slice(0, 3).map((x) => `${x[1]}/${x[2]}(${x[3]})`).join('  '));
  }
  return out;
}, REF);
console.log(res.join('\n')); await b.close(); s.close();
