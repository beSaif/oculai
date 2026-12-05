// Screenshots: node scripts/shoot.mjs <page.html> <outdir> <arg1> <arg2> ...
// Calls window.paint(arg) (or window.seek(+arg) for index.html) and saves <outdir>/<arg>.png
import { chromium } from 'playwright';
import fs from 'node:fs';
import { serve, ROOT } from './serve.mjs';
const [page, outdir, ...items] = process.argv.slice(2);
fs.mkdirSync(ROOT + outdir, { recursive: true });
const { srv, url } = await serve();
const browser = await chromium.launch();
const pg = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
pg.on('pageerror', e => console.error('PAGE ERROR', e.message));
pg.on('console', m => m.type() === 'error' && console.error('CONSOLE', m.text()));
await pg.goto(`${url}/${page}`);
await pg.evaluate(() => window.ready);
for (const it of items) {
  await pg.evaluate(a => (window.seek ? window.seek(+a) : window.paint(a)), it);
  await pg.locator('canvas').first().screenshot({ path: `${ROOT}${outdir}/${it}.png` });
  console.log('shot', it);
}
await browser.close(); srv.close();
