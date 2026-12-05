// Critique stills + contact sheet.
// node stills.mjs [outdir=critique/latest] [times...]  -> <outdir>/<t>.png and <outdir>/contact_sheet.jpg
import { chromium } from 'playwright';
import fs from 'node:fs';
import { serve, ROOT } from './scripts/serve.mjs';
const [outdir = 'critique/latest', ...rest] = process.argv.slice(2);
const times = rest.length ? rest.map(Number) : [1.0, 4.0, 9.5, 12.0, 14.0, 21.0, 25.0, 27.5];
const dir = ROOT + outdir; fs.mkdirSync(dir, { recursive: true });
const { srv, url } = await serve();
const browser = await chromium.launch();
const pg = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
pg.on('pageerror', e => console.error('PAGE ERROR', e.message));
await pg.goto(`${url}/index.html`); await pg.evaluate(() => window.ready);
const shots = [];
for (const t of times) {
  const data = await pg.evaluate(t => { window.seek(t); return document.getElementById('film').toDataURL('image/png'); }, t);
  const file = `${dir}/${t.toFixed(1)}.png`; fs.writeFileSync(file, Buffer.from(data.split(',')[1], 'base64')); shots.push(data);
}
// compose the contact sheet in the browser (4 x 2, labelled)
const sheet = await pg.evaluate(async ({ shots, times }) => {
  const tw = 640, th = 360, pad = 16, lab = 40, cols = 4, rows = Math.ceil(shots.length / cols);
  const c = document.createElement('canvas'); c.width = cols * tw + (cols + 1) * pad; c.height = rows * (th + lab) + (rows + 1) * pad;
  const g = c.getContext('2d'); g.fillStyle = '#1b1715'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < shots.length; i++) {
    const im = new Image(); im.src = shots[i]; await im.decode();
    const x = pad + (i % cols) * (tw + pad), y = pad + Math.floor(i / cols) * (th + lab + pad);
    g.drawImage(im, x, y + lab, tw, th);
    g.fillStyle = '#e9dfcd'; g.font = '600 24px "Avenir Next"'; g.fillText(`${times[i].toFixed(1)} s`, x + 4, y + 28);
  }
  return c.toDataURL('image/jpeg', 0.9);
}, { shots, times });
fs.writeFileSync(`${dir}/contact_sheet.jpg`, Buffer.from(sheet.split(',')[1], 'base64'));
console.log('wrote', outdir, times.join(', '));
await browser.close(); srv.close();
