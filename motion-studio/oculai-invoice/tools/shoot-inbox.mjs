// Shoots the live Inbox for the film's last scene and measures its rows.
// node tools/shoot-inbox.mjs [url] -> refs/inbox.png (2x) + refs/inbox.json
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const url = process.argv[2] || 'http://localhost:3000/inbox';
const W = 1512, H = 851;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
await p.addInitScript(() => { try { localStorage.setItem('lang', 'en'); } catch {} });
await p.goto(url, { waitUntil: 'networkidle' });
await p.addStyleTag({ content: 'nextjs-portal{display:none!important} *{caret-color:transparent!important}' });
await p.waitForSelector('tbody tr');
await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (b.textContent.includes('Sees chip')) { b.parentElement.remove(); break; } });
await p.mouse.move(W - 2, H - 2);
await p.waitForTimeout(800);
const m = await p.evaluate(() => {
  const R = (el) => { const r = el.getBoundingClientRect(); return { x: +r.x.toFixed(2), y: +r.y.toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2) }; };
  const st = (el) => { const s = getComputedStyle(el); return { font: s.fontFamily.split(',')[0], size: s.fontSize, fw: s.fontWeight, color: s.color, bg: s.backgroundColor, border: s.borderColor, radius: s.borderRadius }; };
  const leaves = (root) => [...root.querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => {
    const rng = document.createRange(); const tn = [...e.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim()); rng.selectNodeContents(tn);
    const r = rng.getBoundingClientRect();
    return { text: e.textContent.trim().slice(0, 60), x: +r.x.toFixed(2), y: +r.y.toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2), ...st(e) };
  });
  const rows = [...document.querySelectorAll('tbody tr')];
  const row = (tr) => ({ rect: R(tr), cells: [...tr.children].map((td) => ({ rect: R(td), leaves: leaves(td), parts: [...td.querySelectorAll('span,div,svg')].slice(0, 12).map((e) => ({ tag: e.tagName, cls: (e.getAttribute('class') || '').slice(0, 80), rect: R(e), ...st(e) })) })) });
  const noTotal = rows.find((tr) => /No total/.test(tr.textContent));
  return {
    viewport: [innerWidth, innerHeight], aside: R(document.querySelector('aside')), main: R(document.querySelector('main')),
    h1: document.querySelector('main h1') && { ...R(document.querySelector('main h1')), text: document.querySelector('main h1').textContent },
    table: R(document.querySelector('table')), thead: R(document.querySelector('thead')),
    rows: rows.slice(0, 3).map(row), noTotal: noTotal && row(noTotal),
    rowRects: rows.slice(0, 16).map((tr) => R(tr)),
    body: st(document.body),
    thead_labels: [...document.querySelectorAll('thead th')].map((th) => ({ text: th.textContent.trim(), leaves: leaves(th), rect: R(th), bg: getComputedStyle(th).backgroundColor })),
    trBorder: getComputedStyle(rows[0]).borderBottomColor + ' / ' + getComputedStyle(rows[0].children[0]).borderBottomColor + ' ' + getComputedStyle(rows[0].children[0]).borderBottomWidth,
    tabs: [...document.querySelectorAll('main [role=tab], main section button')].slice(0, 6).map((b) => ({ text: b.textContent.trim(), rect: R(b), pills: [...b.querySelectorAll('span')].map((s) => ({ text: s.textContent.trim(), rect: R(s), ...st(s) })) })),
    navBadge: [...document.querySelectorAll('aside a')].filter((a) => /Inbox/.test(a.textContent)).map((a) => ({ rect: R(a), ...st(a), spans: [...a.querySelectorAll('span')].map((s) => ({ text: s.textContent.trim(), rect: R(s), ...st(s) })) })),
    medium: rows.map((tr) => tr.children[5]).filter((td) => /^(4[0-9]|5[0-9]|6[0-9])$/.test(td.textContent.trim())).slice(0, 3).map((td) => ({ n: td.textContent.trim(), ...st([...td.querySelectorAll('*')].find((e) => e.textContent.trim() === td.textContent.trim() && !e.children.length)) })),
    card: (() => { const el = document.querySelector('table').closest('section') || document.querySelector('table').parentElement; return { ...R(el), ...st(el) }; })(),
  };
});
await p.screenshot({ path: new URL('../refs/inbox.png', import.meta.url).pathname });
writeFileSync(new URL('../refs/inbox.json', import.meta.url).pathname, JSON.stringify(m, null, 1));
await p.setViewportSize({ width: W, height: 1400 });
await p.waitForTimeout(500);
await p.screenshot({ path: new URL('../refs/inbox_tall.png', import.meta.url).pathname });
const tall = await p.evaluate(() => [...document.querySelectorAll('tbody tr')].slice(0, 3).map((tr) => tr.getBoundingClientRect().y));
console.log('tall rows y', tall);
await b.close();
console.log('ok', m.viewport, 'rows', m.rowRects.length, 'noTotal', !!m.noTotal);
