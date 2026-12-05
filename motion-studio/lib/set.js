// The office set: one continuous side-on strip so whip pans never run out of background.
// World units: floor line at y = 900, a standing adult is ~570 tall.
//   x < 2520   open office (Dana's route, Milo's desk at 1750, DIRECTOR door at 2360)
//   3300-3400  partition column (open-office wall in between keeps Greg's door out of the walk)
//   x > 3400   Greg's office (interior door 3590, hoop 4130, desk + Greg 4840)
import { INK, G, paperStack } from './rigs.js';
import { rngList } from './motion.js';

export const FLOOR = 900;
export const LAYOUT = {
  danaStartX: 0, doorX: 2360, partition: [3300, 3400], innerDoorX: 3590,
  hoop: { x: 4130, rimY: 482, rimR: 36 }, greg: { x: 4840, hipY: 742 }, gregDesk: [4500, 5110, 662],
  milo: { x: 1750, hipY: 742 }, miloDesk: [1470, 2110, 656], mug: { x: 1585 }, stackOnDesk: { x: 2010 },
};
const C = {
  wall: '#e7dbc6', wallShade: '#dccdb4', wains: '#cdb99a', trim: '#f3ece0', floor: '#8d8574', floorLine: '#81796a',
  window: '#cfe0e2', windowFrame: '#f4efe5', blind: 'rgba(120,110,95,0.28)', wood: '#a6784f', woodShade: '#8a603c', woodTop: '#b98a5e',
  metal: '#9aa0a2', plant: '#6f8b5e', plantShade: '#58714a', pot: '#b9694a', monitor: '#3c3a3b', screen: '#9fb8b9',
  gregWall: '#dcc4a3', gregWains: '#8b6644', gregWainsLine: '#76563a', rug: '#7a3f3a', rugEdge: '#d6b46a',
  column: '#c3b194', glass: 'rgba(214,230,232,0.78)',
};
const R = rngList(31337, 400);
const fsx = (ctx, fill, stroke = INK, lw = G.lw) => { if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke(); } };
const rect = (ctx, x, y, w, h) => { ctx.beginPath(); ctx.rect(x, y, w, h); };
const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

// ------------------------------------------------------------------ background (walls, floor)
export function drawBackground(ctx, view) {
  const x0 = view.x0 - 50, x1 = view.x1 + 50, top = Math.min(view.y0, -400) - 50, bot = Math.max(view.y1, 1800) + 50;
  // open office wall
  const pA = LAYOUT.partition[0], pB = LAYOUT.partition[1];
  ctx.fillStyle = C.wall; ctx.fillRect(x0, top, Math.max(0, Math.min(x1, pA) - x0), FLOOR - top);
  ctx.fillStyle = C.gregWall; if (x1 > pB) ctx.fillRect(Math.max(x0, pB), top, x1 - Math.max(x0, pB), FLOOR - top);
  // wainscot bands
  ctx.fillStyle = C.wains; if (x0 < pA) ctx.fillRect(x0, 690, Math.min(x1, pA) - x0, FLOOR - 690);
  ctx.fillStyle = C.gregWains; if (x1 > pB) ctx.fillRect(Math.max(x0, pB), 640, x1 - Math.max(x0, pB), FLOOR - 640);
  ctx.strokeStyle = C.gregWainsLine; ctx.lineWidth = G.lw * 0.8;
  for (let x = Math.ceil(Math.max(x0, pB) / 120) * 120; x < x1; x += 120) { ctx.beginPath(); ctx.moveTo(x, 650); ctx.lineTo(x, FLOOR - 10); ctx.stroke(); }
  ctx.fillStyle = C.trim; ctx.fillRect(x0, 682, Math.min(x1, pA) - x0, 10);
  if (x1 > pB) { ctx.fillStyle = '#6f5034'; ctx.fillRect(Math.max(x0, pB), 632, x1 - Math.max(x0, pB), 10); }
  // ceiling line + light panels (only seen when the camera tilts up)
  ctx.fillStyle = '#efe7d8'; ctx.fillRect(x0, top, x1 - x0, 40 - top);
  ctx.fillStyle = '#d9cfbd'; ctx.fillRect(x0, 36, x1 - x0, 6);
  // floor: carpet with soft stripes, baseboard
  ctx.fillStyle = C.floor; ctx.fillRect(x0, FLOOR, x1 - x0, bot - FLOOR);
  ctx.strokeStyle = C.floorLine; ctx.lineWidth = 2;
  for (let y = FLOOR + 40; y < bot; y += 70) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
  ctx.fillStyle = '#6d6556'; ctx.fillRect(x0, FLOOR - 14, x1 - x0, 14);
  // Greg's rug
  if (x1 > 4080 && x0 < 5480) { ctx.beginPath(); ctx.ellipse(4730, FLOOR + 70, 720, 70, 0, 0, Math.PI * 2); fsx(ctx, C.rug, C.rugEdge, 6); }
}

// ------------------------------------------------------------------ props
function windowOffice(ctx, x, y, w, h) {
  rect(ctx, x - 12, y - 12, w + 24, h + 24); fsx(ctx, C.windowFrame);
  rect(ctx, x, y, w, h); fsx(ctx, C.window, INK, G.lw * 0.7);
  // distant buildings
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  for (let i = 0; i < 7; i++) { const bw = 40 + R[(x + i * 13) % 400] * 50, bh = 60 + R[(x * 3 + i * 7) % 400] * 150; ctx.fillStyle = i % 2 ? '#b9cacc' : '#aebfc2'; ctx.fillRect(x + i * (w / 6) - 10, y + h - bh, bw, bh); }
  ctx.strokeStyle = C.blind; ctx.lineWidth = 3;
  for (let yy = y + 10; yy < y + h * 0.55; yy += 13) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); }
  ctx.restore();
  ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); ctx.strokeStyle = C.windowFrame; ctx.lineWidth = 10; ctx.stroke();
}
function plant(ctx, x, s = 1) {
  ctx.save(); ctx.translate(x, FLOOR); ctx.scale(s, s);
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + (i - 4) * 0.28, L = 150 + R[i * 9 % 400] * 90;
    ctx.beginPath(); ctx.moveTo(0, -110);
    ctx.quadraticCurveTo(Math.cos(a) * L * 0.5 - 20, -110 + Math.sin(a) * L * 0.7, Math.cos(a) * L, -110 + Math.sin(a) * L);
    ctx.quadraticCurveTo(Math.cos(a) * L * 0.5 + 20, -110 + Math.sin(a) * L * 0.5, 0, -110);
    fsx(ctx, i % 2 ? C.plant : C.plantShade, INK, G.lw * 0.7);
  }
  ctx.beginPath(); ctx.moveTo(-48, -120); ctx.lineTo(48, -120); ctx.lineTo(36, 0); ctx.lineTo(-36, 0); ctx.closePath(); fsx(ctx, C.pot);
  ctx.restore();
}
function deskBack(ctx, x0, x1, topY) { // a background desk against the wall with a monitor and a chair back
  rect(ctx, x0, topY, x1 - x0, 16); fsx(ctx, C.woodTop);
  rect(ctx, x0 + 10, topY + 16, 14, FLOOR - topY - 16); fsx(ctx, C.woodShade); rect(ctx, x1 - 24, topY + 16, 14, FLOOR - topY - 16); fsx(ctx, C.woodShade);
  const mx = (x0 + x1) / 2;
  rr(ctx, mx - 70, topY - 110, 140, 90, 6); fsx(ctx, C.monitor); rect(ctx, mx - 60, topY - 102, 120, 72); fsx(ctx, C.screen, null);
  rect(ctx, mx - 8, topY - 20, 16, 20); fsx(ctx, C.monitor);
  rr(ctx, mx - 60, topY - 40, 120, 150, 30); fsx(ctx, '#4f5a5e'); // chair back (front of desk, towards camera)
  rect(ctx, mx - 6, topY + 110, 12, FLOOR - topY - 140); fsx(ctx, '#3e4649'); rect(ctx, mx - 50, FLOOR - 30, 100, 10); fsx(ctx, '#3e4649');
}
function waterCooler(ctx, x) {
  rr(ctx, x - 45, FLOOR - 330, 90, 330, 10); fsx(ctx, '#e9e6df');
  ctx.beginPath(); ctx.ellipse(x, FLOOR - 400, 42, 70, 0, 0, Math.PI * 2); fsx(ctx, 'rgba(150,200,220,0.75)');
  rect(ctx, x - 18, FLOOR - 250, 36, 14); fsx(ctx, '#5a8fb0');
}
function clock(ctx, x, y) { // reads 9:04, matching the stamp
  ctx.beginPath(); ctx.arc(x, y, 46, 0, Math.PI * 2); fsx(ctx, '#fbf8f1', INK, G.lw * 1.4);
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 36, y + Math.sin(a) * 36); ctx.lineTo(x + Math.cos(a) * 41, y + Math.sin(a) * 41); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke(); }
  const hA = (9 + 4 / 60) / 12 * Math.PI * 2 - Math.PI / 2, mA = 4 / 60 * Math.PI * 2 - Math.PI / 2;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(hA) * 22, y + Math.sin(hA) * 22); ctx.lineWidth = 5; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(mA) * 34, y + Math.sin(mA) * 34); ctx.lineWidth = 3.5; ctx.stroke();
}
function corkboard(ctx, x, y) {
  rect(ctx, x, y, 220, 150); fsx(ctx, '#c49a6c', '#7b5a3b', 8);
  const cols = ['#f3efe4', '#f0cf4f', '#cfe0e2', '#f3efe4', '#e8b4a8'];
  for (let i = 0; i < 6; i++) { ctx.save(); ctx.translate(x + 30 + (i % 3) * 65, y + 30 + Math.floor(i / 3) * 62); ctx.rotate((R[i * 5] - 0.5) * 0.3); rect(ctx, 0, 0, 48, 40); fsx(ctx, cols[i % 5], INK, 1.5); ctx.restore(); }
}
function door(ctx, x, mirrored) { // frosted glass door with DIRECTOR lettering (a prop)
  const w = 230, top = 236;
  rect(ctx, x - w / 2 - 14, top - 14, w + 28, FLOOR - top + 14); fsx(ctx, '#7a5a3c');
  rect(ctx, x - w / 2, top, w, FLOOR - top); fsx(ctx, '#d7e3e2', INK, G.lw);
  rect(ctx, x - w / 2 + 18, top + 18, w - 36, 380); fsx(ctx, 'rgba(240,247,247,0.9)', INK, G.lw * 0.6);
  ctx.save(); ctx.translate(x, top + 150); if (mirrored) ctx.scale(-1, 1);
  ctx.fillStyle = '#3a2b25'; ctx.font = '700 30px Futura, "Avenir Next", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('DIRECTOR', 0, 0); ctx.fillRect(-70, 24, 140, 3);
  ctx.restore();
  ctx.beginPath(); ctx.arc(x + (mirrored ? -1 : 1) * (w / 2 - 26), top + 430, 10, 0, Math.PI * 2); fsx(ctx, '#c9a24a');
}
function gregWindow(ctx, x, y, w, h) {
  rect(ctx, x - 16, y - 16, w + 32, h + 32); fsx(ctx, '#6f5034');
  const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#bcd3d8'); g.addColorStop(1, '#e8dcc6');
  rect(ctx, x, y, w, h); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = G.lw * 0.7; ctx.stroke();
  ctx.save(); rect(ctx, x, y, w, h); ctx.clip();
  for (let i = 0; i < 10; i++) { const bw = 50 + R[i * 3] * 70, bh = 90 + R[i * 7] * 210; ctx.fillStyle = i % 2 ? '#9fb2b6' : '#93a6aa'; ctx.fillRect(x + i * (w / 9) - 20, y + h - bh, bw, bh);
    ctx.fillStyle = 'rgba(240,230,190,0.55)'; for (let k = 0; k < 6; k++) ctx.fillRect(x + i * (w / 9) - 10 + (k % 2) * 22, y + h - bh + 16 + Math.floor(k / 2) * 34, 10, 14); }
  ctx.restore();
  for (const fx of [x + w / 3, x + 2 * w / 3]) { ctx.beginPath(); ctx.moveTo(fx, y); ctx.lineTo(fx, y + h); ctx.strokeStyle = '#6f5034'; ctx.lineWidth = 10; ctx.stroke(); }
}
function bookshelf(ctx, x) {
  rect(ctx, x, 260, 300, FLOOR - 260); fsx(ctx, '#7b5636');
  const cols = ['#7a2e3a', '#5f7b4f', '#c99a34', '#46525a', '#b8322e', '#e7dbc6'];
  for (let s = 0; s < 4; s++) {
    const sy = 290 + s * 150; rect(ctx, x + 14, sy + 120, 272, 12); fsx(ctx, '#5e412a', null);
    let bx = x + 20; let i = 0;
    while (bx < x + 270) { const bw = 16 + R[(s * 31 + i) % 400] * 18, bh = 70 + R[(s * 17 + i * 3) % 400] * 45; rect(ctx, bx, sy + 120 - bh, bw, bh); fsx(ctx, cols[(s + i) % 6], INK, 1.5); bx += bw + 2; i++; }
  }
}
function award(ctx, x, y) {
  rect(ctx, x, y, 120, 150); fsx(ctx, '#c9a24a', INK, G.lw); rect(ctx, x + 14, y + 14, 92, 122); fsx(ctx, '#f6f0e2', null);
  ctx.beginPath(); ctx.arc(x + 60, y + 60, 22, 0, Math.PI * 2); fsx(ctx, '#d9b24a', INK, 1.5);
  ctx.strokeStyle = 'rgba(58,43,37,0.5)'; ctx.lineWidth = 2; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(x + 30, y + 98 + k * 10); ctx.lineTo(x + 90, y + 98 + k * 10); ctx.stroke(); }
}
export function hoop(ctx, wobble = 0) {
  const { x, rimY, rimR } = LAYOUT.hoop;
  rect(ctx, x - 62, rimY - 92, 124, 84); fsx(ctx, '#fbf8f1', INK, G.lw);
  rect(ctx, x - 26, rimY - 64, 52, 40); fsx(ctx, null, '#c0612c', 4);
  rect(ctx, x - 6, rimY - 10, 12, 12); fsx(ctx, '#9aa0a2');
  // net (behind front rim)
  ctx.strokeStyle = 'rgba(250,250,245,0.95)'; ctx.lineWidth = 2.5;
  for (let i = 0; i <= 6; i++) { const u = i / 6, xt = x - rimR + u * rimR * 2, xb = x - rimR * 0.6 + u * rimR * 1.2; ctx.beginPath(); ctx.moveTo(xt, rimY); ctx.lineTo(xb + Math.sin(i + wobble * 20) * wobble * 4, rimY + 52); ctx.stroke(); }
  for (let k = 1; k <= 3; k++) { const yy = rimY + k * 15, half = rimR * (1 - k * 0.12); ctx.beginPath(); ctx.moveTo(x - half, yy); ctx.lineTo(x + half, yy); ctx.stroke(); }
  // rim
  ctx.beginPath(); ctx.ellipse(x, rimY + wobble * 3, rimR + 2, 7, wobble * 0.08, 0, Math.PI * 2); fsx(ctx, null, '#d0562a', 6);
  ctx.beginPath(); ctx.ellipse(x, rimY + wobble * 3, rimR + 2, 7, wobble * 0.08, 0, Math.PI * 2); ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
}
function trashCan(ctx, x) {
  ctx.beginPath(); ctx.moveTo(x - 46, FLOOR - 110); ctx.lineTo(x + 46, FLOOR - 110); ctx.lineTo(x + 38, FLOOR); ctx.lineTo(x - 38, FLOOR); ctx.closePath(); fsx(ctx, '#7d8486');
  ctx.strokeStyle = 'rgba(40,40,40,0.25)'; ctx.lineWidth = 2; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(x + k * 16, FLOOR - 104); ctx.lineTo(x + k * 13, FLOOR - 6); ctx.stroke(); }
  // a few earlier paper balls inside, peeking out
  for (let i = 0; i < 3; i++) paperBall(ctx, x - 20 + i * 20, FLOOR - 112 + (i % 2) * 6, 13, i);
}
export function paperBall(ctx, x, y, r = 14, seed = 0, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, rr2 = r * (0.82 + R[(seed * 9 + i) % 400] * 0.3); i ? ctx.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2) : ctx.moveTo(Math.cos(a) * rr2, Math.sin(a) * rr2); }
  ctx.closePath(); fsx(ctx, '#f6f1e6', INK, G.lw * 0.7);
  ctx.strokeStyle = 'rgba(58,43,37,0.45)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.1); ctx.lineTo(r * 0.1, r * 0.2); ctx.lineTo(r * 0.4, -r * 0.4); ctx.stroke();
  ctx.restore();
}
function column(ctx) {
  const [a, b] = LAYOUT.partition;
  rect(ctx, a, -1200, b - a, FLOOR + 1200); fsx(ctx, C.column, INK, G.lw);
  ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(b - 24, -1200, 24, FLOOR + 1200);
}

// back-wall layer: everything behind the characters
export function drawBackWall(ctx, view) {
  const vis = (a, b) => b > view.x0 - 60 && a < view.x1 + 60;
  for (let wx = -4400; wx < 3000; wx += 900) if (wx !== 2000) if (vis(wx, wx + 360)) windowOffice(ctx, wx, 170, 360, 400);
  if (vis(-2600, -2380)) corkboard(ctx, -2600, 260);
  if (vis(1180, 1320)) clock(ctx, 1250, 250);
  if (vis(400, 640)) corkboard(ctx, 420, 250);
  if (vis(LAYOUT.doorX - 140, LAYOUT.doorX + 140)) door(ctx, LAYOUT.doorX, false);
  if (vis(LAYOUT.innerDoorX - 140, LAYOUT.innerDoorX + 140)) door(ctx, LAYOUT.innerDoorX, true);
  if (vis(4560, 5200)) gregWindow(ctx, 4580, 180, 600, 380);
  if (vis(3820, 3950)) award(ctx, 3830, 250);
  if (vis(5340, 5660)) bookshelf(ctx, 5350);
  if (vis(5880, 6240)) windowOffice(ctx, 5880, 170, 360, 400);
  if (vis(2560, 2780)) corkboard(ctx, 2570, 270);
}
// furniture layer behind characters but in front of the wall
export function drawFurnitureBack(ctx, view, hoopWobble = 0) {
  const vis = (a, b) => b > view.x0 - 60 && a < view.x1 + 60;
  for (const dx of [-3700, -2900, -1500, -600, 900, 2760]) if (vis(dx, dx + 420)) deskBack(ctx, dx, dx + 420, 640);
  if (vis(150, 260)) waterCooler(ctx, 200);
  for (const px of [-2100, -1000, 1330, 2240, 3220, 4340]) if (vis(px - 140, px + 140)) plant(ctx, px, px === 4340 ? 1.1 : 0.95);
  if (vis(LAYOUT.hoop.x - 80, LAYOUT.hoop.x + 80)) { hoop(ctx, hoopWobble); trashCan(ctx, LAYOUT.hoop.x); }
  // Greg's executive chair back
  if (vis(4680, 5000)) { rr(ctx, 4730, 380, 220, 420, 50); fsx(ctx, '#3f2e2a'); rr(ctx, 4755, 405, 170, 300, 36); fsx(ctx, '#4d3832', null); }
}
export function drawPartition(ctx, view) { if (view.x1 > LAYOUT.partition[0] - 60 && view.x0 < LAYOUT.partition[1] + 60) column(ctx); }

// front layer: desks in front of seated characters
export function drawGregDesk(ctx) {
  const [a, b, top] = LAYOUT.gregDesk;
  rect(ctx, a, top, b - a, 24); fsx(ctx, C.woodTop);
  rect(ctx, a + 10, top + 24, b - a - 20, FLOOR - top - 24); fsx(ctx, C.wood);
  ctx.strokeStyle = C.woodShade; ctx.lineWidth = 3; for (let x = a + 60; x < b - 40; x += 90) { ctx.beginPath(); ctx.moveTo(x, top + 50); ctx.lineTo(x, FLOOR - 30); ctx.stroke(); }
  // desk toys: nameplate prop, a coffee tumbler, stacked paper balls ammo
  rect(ctx, a + 70, top - 34, 150, 34); fsx(ctx, '#c9a24a');
  ctx.fillStyle = INK; ctx.font = '700 18px Futura, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('GREG · DIRECTOR', a + 145, top - 17);
  rr(ctx, b - 120, top - 70, 44, 70, 8); fsx(ctx, '#2f3b40');
  for (let i = 0; i < 4; i++) paperBall(ctx, a + 300 + i * 26 - (i > 2 ? 39 : 0), top - 14 - (i > 2 ? 22 : 0), 13, i + 4);
}
export function drawMiloDesk(ctx, { mugY = 0, mugRot = 0, penY = 0 } = {}) {
  const [a, b, top] = LAYOUT.miloDesk;
  rect(ctx, a, top, b - a, 22); fsx(ctx, C.woodTop);
  rect(ctx, a + 8, top + 22, b - a - 16, FLOOR - top - 22); fsx(ctx, C.wood);
  rect(ctx, a + 30, top + 52, 160, 70); fsx(ctx, C.woodShade, INK, G.lw * 0.7); rect(ctx, a + 30, top + 140, 160, 70); fsx(ctx, C.woodShade, INK, G.lw * 0.7);
  ctx.beginPath(); ctx.arc(a + 110, top + 87, 6, 0, Math.PI * 2); fsx(ctx, '#d9cfb8'); ctx.beginPath(); ctx.arc(a + 110, top + 175, 6, 0, Math.PI * 2); fsx(ctx, '#d9cfb8');
  // mug (jumps on the slam)
  ctx.save(); ctx.translate(LAYOUT.mug.x, top + mugY); ctx.rotate(mugRot);
  rr(ctx, -26, -62, 52, 62, 8); fsx(ctx, '#f3efe6'); ctx.fillStyle = '#5f7b4f'; ctx.fillRect(-26, -40, 52, 12);
  ctx.beginPath(); ctx.arc(30, -32, 14, -1.3, 1.3); ctx.strokeStyle = INK; ctx.lineWidth = G.lw * 2.4; ctx.stroke(); ctx.strokeStyle = '#f3efe6'; ctx.lineWidth = G.lw * 1.1; ctx.stroke();
  ctx.restore();
  // pen cup + tiny plant
  ctx.save(); ctx.translate(a + 40, top + penY);
  rr(ctx, -18, -50, 36, 50, 5); fsx(ctx, '#46525a');
  for (const [dx, h, col] of [[-8, 34, '#b8322e'], [2, 42, '#2c2a6b'], [10, 30, '#c99a34']]) { rect(ctx, dx - 2, -50 - h + 20, 4, h); fsx(ctx, col, null); }
  ctx.restore();
}
// Milo's monitor sits to the side so his face stays clear
export function drawMiloMonitor(ctx) {
  const x = 1520;
  rr(ctx, x - 90, 470, 120, 150, 6); fsx(ctx, C.monitor); rect(ctx, x - 82, 478, 104, 120); fsx(ctx, C.screen, null);
  rect(ctx, x - 40, 620, 20, 36); fsx(ctx, C.monitor);
}
export { paperStack };
