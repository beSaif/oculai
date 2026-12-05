// node tools/shoot.js "<query>" out.png ...           -> PNG of the canvas for each query
// node tools/shoot.js --times 1,4,8 --out dir [--scale 0.5] [--aspect 16x9]  -> dir/t_<t>.png (one page load)
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { serve } from './serve.js';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const s = await serve();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('pageerror', (e) => console.error('pageerror:', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.error('page:', m.text()); });
const grab = async (file) => {
  const data = await page.evaluate(() => document.getElementById('c').toDataURL('image/png'));
  fs.writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
};
if (args[0] === '--times') {
  const out = opt('--out', 'build/stills'); fs.mkdirSync(out, { recursive: true });
  await page.goto(`${s.url}/index.html?scale=${opt('--scale', '1')}&aspect=${opt('--aspect', '16x9')}`);
  await page.waitForFunction(() => window.READY === true);
  for (const t of opt('--times', '0').split(',')) {
    const n = await page.evaluate((t) => window.seek(t), +t);
    await grab(path.join(out, `t_${t}.png`));
    console.log(`t=${t} subframes=${n}`);
  }
} else {
  for (let i = 0; i < args.length; i += 2) {
    await page.goto(`${s.url}/index.html?${args[i]}`);
    await page.waitForFunction(() => window.READY === true, null, { timeout: 30000 });
    await grab(args[i + 1]); console.log('wrote', args[i + 1]);
  }
}
await browser.close(); s.close();
