// Character rigs. One drawing function per character, fixed proportions and palette
// (identity lock). Every pose is a plain object; drawing is a pure function of it.
import { clamp, lerp, rngList } from './motion.js';

export const INK = '#3a2b25';
// Line weight in world units; scene code sets G.lw = base / sqrt(zoom) each frame so lines
// thicken gently in close-ups instead of ballooning.
export const G = { lw: 3 };

// ------------------------------------------------------------------ palettes
export const DANA = {
  skin: '#a86c47', skinShade: '#8e5838', hair: '#1f1a1b', hairHi: '#3b3133',
  sweater: '#d29b32', sweaterShade: '#b07f22', pants: '#46525a', pantsShade: '#38434a',
  shoe: '#2b2422', iris: '#3b2618', lip: '#7e4431', brow: '#1f1a1b',
};
export const GREG = {
  skin: '#e8b48f', skinShade: '#cf9873', beard: '#c0612c', beardShade: '#9d4a1f',
  turtle: '#7a2e3a', turtleShade: '#5e222c', blazer: '#bf9233', blazerShade: '#9c7525',
  pants: '#3b3a3f', iris: '#4b6a7a', lip: '#a35a4a', brow: '#b4592a',
};
export const MILO = {
  skin: '#ebc7a6', skinShade: '#d2a988', hair: '#bdbab4', hairShade: '#9b9892',
  cardigan: '#5f7b4f', cardiganShade: '#4b633e', shirt: '#f3efe6', bow: '#b8322e', bowShade: '#8f2421',
  iris: '#6f8a48', irisDark: '#3b4a26', irisGold: '#b08b3c', lip: '#b06a5a', brow: '#8d8a84', frame: '#3a2b25',
};

// ------------------------------------------------------------------ helpers
function fs(ctx, fill, stroke = INK, lw = G.lw) {
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(); }
}
function ell(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot, 0, Math.PI * 2); }
function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function limb(ctx, pts, width, fill) {
  // a tapered capsule chain through pts, drawn as thick stroke with outline
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
  ctx.strokeStyle = INK; ctx.lineWidth = width + G.lw * 2; ctx.stroke();
  ctx.strokeStyle = fill; ctx.lineWidth = width; ctx.stroke();
}
const D2R = Math.PI / 180;

// default face pose
export function face(o = {}) {
  return {
    turn: 0, pupilX: 0, pupilY: 0, blinkL: 0, blinkR: 0, browH: 0, browA: 0, browL: 0, browR: 0,
    mouthW: 1, mouthCurve: 0, mouthOpen: 0, teeth: false, wet: 0, tear: -1, lowerLidL: 0, lowerLidR: 0,
    ...o,
  };
}

// ------------------------------------------------------------------ eyes
// Simple eye (Dana, Greg). (x,y) centre, rx/ry white, f face pose, side 'L'|'R' (character's side).
function eyeSimple(ctx, x, y, rx, ry, f, side, pal, irisR) {
  const blink = side === 'L' ? f.blinkL : f.blinkR;
  ctx.save();
  ell(ctx, x, y, rx, ry); fs(ctx, '#fbf7ef', null);
  ctx.clip();
  const px = x + f.pupilX * rx * 0.62, py = y + f.pupilY * ry * 0.5;
  ell(ctx, px, py, irisR, irisR); fs(ctx, pal.iris, null);
  ell(ctx, px, py, irisR * 0.55, irisR * 0.55); fs(ctx, '#120d0c', null);
  ell(ctx, px + irisR * 0.35, py - irisR * 0.4, irisR * 0.28, irisR * 0.28); fs(ctx, '#ffffff', null);
  // upper lid
  const lidY = y - ry + blink * ry * 2.05;
  ctx.beginPath(); ctx.moveTo(x - rx * 1.4, y - ry * 1.6); ctx.lineTo(x + rx * 1.4, y - ry * 1.6);
  ctx.lineTo(x + rx * 1.4, lidY); ctx.quadraticCurveTo(x, lidY + ry * 0.35 * (1 - blink), x - rx * 1.4, lidY); ctx.closePath();
  fs(ctx, pal.skin, null);
  ctx.beginPath(); ctx.moveTo(x - rx * 1.2, lidY); ctx.quadraticCurveTo(x, lidY + ry * 0.35 * (1 - blink), x + rx * 1.2, lidY);
  ctx.strokeStyle = INK; ctx.lineWidth = G.lw * 1.3; ctx.stroke();
  ctx.restore();
  if (blink < 0.97) { ell(ctx, x, y, rx, ry); fs(ctx, null, INK, G.lw * 0.9); }
}

// Hero eye (Milo). Layered so it holds up at 400x: sclera, limbal ring, fibrous iris,
// collarette, pupil, window highlight, paper-stack reflection, tear film.
const FIBRES = rngList(9001, 900);
export function eyeHero(ctx, x, y, rx, ry, f, side, pal) {
  const blink = side === 'L' ? f.blinkL : f.blinkR;
  const lower = side === 'L' ? f.lowerLidL : f.lowerLidR;
  const irisR = 8.2, pupR = 3.7;
  ctx.save();
  ell(ctx, x, y, rx, ry);
  const scl = ctx.createRadialGradient(x, y, 1, x, y, rx * 1.1);
  scl.addColorStop(0, '#fdfaf3'); scl.addColorStop(0.75, '#f6efe4'); scl.addColorStop(1, f.wet > 0.3 ? '#efc9c0' : '#e9ddd0');
  ctx.fillStyle = scl; ctx.fill();
  ctx.clip();
  const px = x + f.pupilX * rx * 0.42, py = y + f.pupilY * ry * 0.38;
  // iris base + radial shading
  const ig = ctx.createRadialGradient(px, py, pupR, px, py, irisR);
  ig.addColorStop(0, pal.irisGold); ig.addColorStop(0.38, pal.iris); ig.addColorStop(0.85, '#55703a'); ig.addColorStop(1, pal.irisDark);
  ell(ctx, px, py, irisR, irisR); ctx.fillStyle = ig; ctx.fill();
  // fibres: thin radial strokes with seeded jitter, light and dark
  ctx.lineCap = 'round';
  for (let i = 0; i < 300; i++) {
    const a = FIBRES[i] * Math.PI * 2, r0 = pupR + 0.15 + FIBRES[i + 300] * 1.2, r1 = irisR * (0.72 + FIBRES[i + 600] * 0.26);
    const bend = (FIBRES[(i * 7) % 900] - 0.5) * 0.18;
    ctx.beginPath();
    ctx.moveTo(px + Math.cos(a) * r0, py + Math.sin(a) * r0);
    ctx.quadraticCurveTo(px + Math.cos(a + bend) * (r0 + r1) / 2, py + Math.sin(a + bend) * (r0 + r1) / 2, px + Math.cos(a) * r1, py + Math.sin(a) * r1);
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(214,190,110,0.55)' : i % 3 === 1 ? 'rgba(40,58,28,0.45)' : 'rgba(150,176,98,0.5)';
    ctx.lineWidth = 0.09 + FIBRES[(i * 13) % 900] * 0.12; ctx.stroke();
  }
  // crypts
  for (let i = 0; i < 18; i++) {
    const a = FIBRES[i * 11 % 900] * Math.PI * 2, r = pupR + 1.6 + FIBRES[i * 17 % 900] * 2.2;
    ell(ctx, px + Math.cos(a) * r, py + Math.sin(a) * r, 0.35 + FIBRES[i * 5 % 900] * 0.3, 0.18, a); ctx.fillStyle = 'rgba(35,48,22,0.55)'; ctx.fill();
  }
  // collarette (irregular golden ring)
  ctx.beginPath();
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2, r = pupR + 1.25 + (FIBRES[(i * 3) % 900] - 0.5) * 0.5;
    const X = px + Math.cos(a) * r, Y = py + Math.sin(a) * r; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
  }
  ctx.strokeStyle = 'rgba(176,139,60,0.8)'; ctx.lineWidth = 0.35; ctx.stroke();
  // limbal ring
  ell(ctx, px, py, irisR, irisR); ctx.strokeStyle = 'rgba(30,38,20,0.9)'; ctx.lineWidth = 0.9; ctx.stroke();
  // pupil: solid near-black, ragged edge ring
  ell(ctx, px, py, pupR, pupR); ctx.fillStyle = '#050505'; ctx.fill();
  ell(ctx, px, py, pupR + 0.12, pupR + 0.12); ctx.strokeStyle = 'rgba(20,16,10,0.9)'; ctx.lineWidth = 0.25; ctx.stroke();
  // reflection of the paper stack, upper-left of the iris (curved on the cornea)
  ctx.save(); ctx.translate(px - 4.9, py - 3.2); ctx.rotate(-0.25); ctx.globalAlpha = 0.78;
  ctx.beginPath(); ctx.moveTo(-1.1, 1.2); ctx.lineTo(1.0, 1.25); ctx.lineTo(1.15, -1.25); ctx.lineTo(-0.95, -1.3); ctx.closePath();
  ctx.fillStyle = '#efe6d2'; ctx.fill();
  ctx.strokeStyle = 'rgba(120,110,95,0.7)'; ctx.lineWidth = 0.07;
  for (let k = -1.0; k < 1.2; k += 0.16) { ctx.beginPath(); ctx.moveTo(-1.05, k); ctx.lineTo(1.1, k + 0.03); ctx.stroke(); }
  ctx.fillStyle = '#e8c650'; ctx.fillRect(-0.35, -0.6, 0.7, 0.55); // the sticky note
  ctx.restore();
  // window highlight upper-right (two panes) + small secondary dot
  ctx.save(); ctx.translate(px + 3.5, py - 3.9); ctx.rotate(0.12);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  rrect(ctx, -1.25, -1.1, 1.15, 2.2, 0.35); ctx.fill(); rrect(ctx, 0.15, -1.1, 1.15, 2.2, 0.35); ctx.fill();
  ctx.restore();
  ell(ctx, px + 4.6, py + 2.1, 0.45, 0.45); ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();
  // tear film when welling up: glossy band along the lower lid + extra glints
  if (f.wet > 0) {
    ctx.globalAlpha = clamp(f.wet);
    const wy = y + ry * (0.78 - lower * 0.4);
    ctx.beginPath(); ctx.ellipse(x, wy, rx * 0.95, ry * 0.32, 0, Math.PI * 1.05, Math.PI * 1.95, true);
    ctx.strokeStyle = 'rgba(210,235,245,0.9)'; ctx.lineWidth = 1.6; ctx.stroke();
    ell(ctx, px - 3.2, py + 4.4, 1.1, 0.5); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
    ell(ctx, px + 2.6, py + 4.9, 0.7, 0.35); ctx.fill();
    ctx.globalAlpha = 1;
  }
  // lower lid push (twitch / welling) then upper lid
  if (lower > 0) {
    const ly = y + ry - lower * ry * 0.9;
    ctx.beginPath(); ctx.moveTo(x - rx * 1.4, y + ry * 1.5); ctx.lineTo(x - rx * 1.4, ly); ctx.quadraticCurveTo(x, ly - ry * 0.25, x + rx * 1.4, ly); ctx.lineTo(x + rx * 1.4, y + ry * 1.5); ctx.closePath();
    ctx.fillStyle = pal.skin; ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - rx * 1.1, ly); ctx.quadraticCurveTo(x, ly - ry * 0.25, x + rx * 1.1, ly); ctx.strokeStyle = INK; ctx.lineWidth = G.lw * 0.7; ctx.stroke();
  }
  const lidY = y - ry + blink * ry * 2.05;
  ctx.beginPath(); ctx.moveTo(x - rx * 1.4, y - ry * 1.6); ctx.lineTo(x + rx * 1.4, y - ry * 1.6);
  ctx.lineTo(x + rx * 1.4, lidY); ctx.quadraticCurveTo(x, lidY + ry * 0.3 * (1 - blink), x - rx * 1.4, lidY); ctx.closePath();
  ctx.fillStyle = pal.skin; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - rx * 1.15, lidY); ctx.quadraticCurveTo(x, lidY + ry * 0.3 * (1 - blink), x + rx * 1.15, lidY);
  ctx.strokeStyle = INK; ctx.lineWidth = G.lw * 1.2; ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------------ shared face parts
function brows(ctx, cx, y, sep, f, len, thick, color) {
  for (const [s, extra] of [[-1, f.browR], [1, f.browL]]) { // character's right is screen-left
    const bx = cx + s * sep, by = y - (f.browH + extra) * 7;
    const a = (f.browA * 14) * D2R * -s; // positive browA = inner ends up (worry)
    ctx.save(); ctx.translate(bx, by); ctx.rotate(a);
    ctx.beginPath(); ctx.moveTo(-len / 2, 1); ctx.quadraticCurveTo(0, -3, len / 2, 1);
    ctx.strokeStyle = color; ctx.lineWidth = thick; ctx.lineCap = 'round'; ctx.stroke();
    ctx.restore();
  }
}

function mouth(ctx, x, y, f, pal, base = 14) {
  const w = base * f.mouthW, c = f.mouthCurve * 6, o = clamp(f.mouthOpen) * 13;
  const lx = x - w, rx = x + w, cy = y - c; // corners
  if (o < 0.6 && !f.teeth) {
    ctx.beginPath(); ctx.moveTo(lx, cy); ctx.quadraticCurveTo(x, y + c * 0.9, rx, cy);
    ctx.strokeStyle = INK; ctx.lineWidth = G.lw * 1.15; ctx.lineCap = 'round'; ctx.stroke();
    return;
  }
  // open mouth: upper lip gently curved, lower lip a deeper U (deeper when smiling)
  const upCtl = cy + (f.teeth ? c * 0.35 : c * 0.6) - o * 0.2;
  const loCtl = cy + c * 1.6 + o * 1.6 + (f.teeth ? 7 : 0);
  const shape = () => { ctx.beginPath(); ctx.moveTo(lx, cy); ctx.quadraticCurveTo(x, upCtl, rx, cy); ctx.quadraticCurveTo(x, loCtl, lx, cy); ctx.closePath(); };
  shape(); ctx.save(); ctx.fillStyle = '#4d1f1f'; ctx.fill(); ctx.clip();
  const midY = (cy + (upCtl + loCtl) / 2) / 2 + 1; // where upper and lower teeth meet
  if (f.teeth) {
    const gap = Math.max(0, o - 6) * 0.5; // clenched: rows touch; talking opens a sliver
    ctx.fillStyle = '#fbf6ea'; ctx.fillRect(lx - 2, cy - 12, w * 2 + 4, midY - gap / 2 - (cy - 12));
    ctx.fillStyle = '#efe7d6'; ctx.fillRect(lx - 2, midY + gap / 2, w * 2 + 4, 40);
    ctx.strokeStyle = 'rgba(58,43,37,0.5)'; ctx.lineWidth = G.lw * 0.45;
    for (let k = -3; k <= 3; k++) { const tx = x + k * w * 0.27; ctx.beginPath(); ctx.moveTo(tx, cy - 12); ctx.lineTo(tx + k * 0.6, midY + 30); ctx.stroke(); }
    ctx.lineWidth = G.lw * 0.7; ctx.beginPath(); ctx.moveTo(lx, midY); ctx.quadraticCurveTo(x, midY + c * 0.5, rx, midY); ctx.stroke();
  } else {
    ell(ctx, x, loCtl * 0.5 + cy * 0.5, w * 0.55, o * 0.4 + 1); fs(ctx, '#b25a55', null); // tongue
  }
  ctx.restore();
  shape(); ctx.strokeStyle = INK; ctx.lineWidth = G.lw * 1.05; ctx.lineJoin = 'round'; ctx.stroke();
}

function nose(ctx, x, y, turn, size, shade) {
  ctx.beginPath(); ctx.moveTo(x + turn * 2, y - size * 1.2);
  ctx.quadraticCurveTo(x + size * 0.9 + turn * 5, y + size * 0.4, x + turn * 3, y + size * 0.55);
  ctx.strokeStyle = shade; ctx.lineWidth = G.lw * 1.1; ctx.lineCap = 'round'; ctx.stroke();
}

function ear(ctx, x, y, s, skin, shade) {
  ell(ctx, x, y, 9 * s, 13 * s); fs(ctx, skin);
  ctx.beginPath(); ctx.arc(x, y, 5 * s, -1.2, 1.2); ctx.strokeStyle = shade; ctx.lineWidth = G.lw * 0.8; ctx.stroke();
}

// ------------------------------------------------------------------ heads
// Each head is drawn around (0,0) = head centre. Dana r~58.
const CURLS = rngList(777, 120);
export function headDana(ctx, f) {
  const p = DANA, t = f.turn, fx = t * 15;
  // back hair mass (curls)
  ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const a = Math.PI * (0.92 + (i / 25) * 1.16) + (CURLS[i] - 0.5) * 0.1, rr = 58 + CURLS[i + 30] * 8;
    const cx = Math.cos(a) * rr * 0.98 - t * 6, cy = Math.sin(a) * rr * 0.92 - 6;
    ctx.moveTo(cx + 13 + CURLS[i + 60] * 5, cy); ctx.arc(cx, cy, 13 + CURLS[i + 60] * 5, 0, Math.PI * 2);
  }
  ctx.strokeStyle = INK; ctx.lineWidth = G.lw * 2; ctx.stroke(); ctx.fillStyle = p.hair; ctx.fill();
  if (t > -0.3) ear(ctx, -50 + fx * 0.7, 8, 0.95, p.skin, p.skinShade);
  if (t < 0.3) ear(ctx, 50 + fx * 0.7, 8, 0.95, p.skin, p.skinShade);
  // face
  ctx.beginPath(); ctx.moveTo(0, -60);
  ctx.bezierCurveTo(36, -60, 54, -32, 53, 6); ctx.bezierCurveTo(52, 40, 30, 62, 0, 62);
  ctx.bezierCurveTo(-30, 62, -52, 40, -53, 6); ctx.bezierCurveTo(-54, -32, -36, -60, 0, -60); ctx.closePath();
  fs(ctx, p.skin);
  // cheek shade on far side
  ctx.save(); ctx.clip(); ell(ctx, -Math.sign(t) * 54, 20, 22, 46); ctx.fillStyle = `rgba(120,64,40,${0.3 * Math.min(1, Math.abs(t) * 2)})`; ctx.fill(); ctx.restore();
  // front curls (fringe)
  ctx.beginPath();
  for (let i = 0; i < 11; i++) {
    const a = Math.PI * (1.08 + (i / 10) * 0.84), rr = 56;
    const cx = Math.cos(a) * rr * 0.95 + fx * 0.3, cy = Math.sin(a) * rr * 0.85 - 10 - CURLS[i + 90] * 4;
    ctx.moveTo(cx + 11 + CURLS[i + 100] * 4, cy); ctx.arc(cx, cy, 11 + CURLS[i + 100] * 4, 0, Math.PI * 2);
  }
  ctx.strokeStyle = INK; ctx.lineWidth = G.lw * 2; ctx.stroke(); ctx.fillStyle = p.hair; ctx.fill();
  ctx.strokeStyle = p.hairHi; ctx.lineWidth = G.lw * 0.8;
  for (let i = 0; i < 7; i++) { const a = Math.PI * (1.15 + i * 0.11); ctx.beginPath(); ctx.arc(Math.cos(a) * 48 + fx * 0.3, Math.sin(a) * 50 - 14, 5, 0.5, 2.6); ctx.stroke(); }
  const ex = 21, ey = 4, eyeW = 1 - Math.abs(t) * 0.22;
  eyeSimple(ctx, fx - ex - t * 3, ey, 10 * (t > 0 ? eyeW : 1), 11, f, 'R', p, 6.5);
  eyeSimple(ctx, fx + ex - t * 3, ey, 10 * (t < 0 ? eyeW : 1), 11, f, 'L', p, 6.5);
  brows(ctx, fx - t * 3, -15, 21, f, 18, G.lw * 2.1, p.brow);
  nose(ctx, fx + t * 4, 20, t, 7, p.skinShade);
  mouth(ctx, fx + t * 4, 38, f, p, 11);
}

export function headGreg(ctx, f) {
  const p = GREG, t = f.turn, fx = t * 17;
  if (t > -0.3) ear(ctx, -60 + fx * 0.6, 8, 1.1, p.skin, p.skinShade);
  if (t < 0.3) ear(ctx, 60 + fx * 0.6, 8, 1.1, p.skin, p.skinShade);
  // big bald dome, broad jaw
  ctx.beginPath(); ctx.moveTo(0, -70);
  ctx.bezierCurveTo(44, -70, 62, -40, 62, 0); ctx.bezierCurveTo(62, 44, 40, 70, 0, 70);
  ctx.bezierCurveTo(-40, 70, -62, 44, -62, 0); ctx.bezierCurveTo(-62, -40, -44, -70, 0, -70); ctx.closePath();
  fs(ctx, p.skin);
  ctx.save(); ctx.clip(); ell(ctx, -Math.sign(t) * 62, 10, 24, 62); ctx.fillStyle = `rgba(160,90,60,${0.28 * Math.min(1, Math.abs(t) * 2)})`; ctx.fill(); ctx.restore();
  // scalp shine
  ell(ctx, 18 + fx * 0.3, -50, 16, 7, -0.35); ctx.fillStyle = 'rgba(255,240,225,0.75)'; ctx.fill();
  // ginger beard: jaw wrap with mouth hole
  ctx.beginPath(); ctx.moveTo(-60 + fx * 0.2, 4);
  ctx.bezierCurveTo(-58, 56, -32, 86, fx * 0.4, 88); ctx.bezierCurveTo(32, 86, 58, 56, 60 + fx * 0.2, 4);
  ctx.bezierCurveTo(48, 24, 30, 26, 18 + fx, 24); ctx.bezierCurveTo(10 + fx, 20, -10 + fx, 20, -18 + fx, 24);
  ctx.bezierCurveTo(-30, 26, -48, 24, -60 + fx * 0.2, 4); ctx.closePath();
  fs(ctx, p.beard);
  ctx.strokeStyle = p.beardShade; ctx.lineWidth = G.lw * 0.8;
  for (let i = 0; i < 9; i++) { const bx = -40 + i * 10 + fx * 0.3; ctx.beginPath(); ctx.moveTo(bx, 58 + Math.abs(i - 4) * -3); ctx.lineTo(bx + 2, 70 - Math.abs(i - 4) * 3); ctx.stroke(); }
  const ex = 22, ey = -6, eyeW = 1 - Math.abs(t) * 0.22;
  eyeSimple(ctx, fx - ex - t * 3, ey, 8 * (t > 0 ? eyeW : 1), 9, f, 'R', p, 5);
  eyeSimple(ctx, fx + ex - t * 3, ey, 8 * (t < 0 ? eyeW : 1), 9, f, 'L', p, 5);
  brows(ctx, fx - t * 3, -24, 22, f, 20, G.lw * 2.6, p.brow);
  nose(ctx, fx + t * 5, 12, t, 9, p.skinShade);
  // mustache over the mouth
  mouth(ctx, fx + t * 4, 46, f, p, 13);
  { const mx = fx + t * 4;
    ctx.beginPath(); ctx.moveTo(mx - 30, 40); ctx.bezierCurveTo(mx - 26, 22, mx - 8, 22, mx, 28);
    ctx.bezierCurveTo(mx + 8, 22, mx + 26, 22, mx + 30, 40); ctx.bezierCurveTo(mx + 16, 34, mx - 16, 34, mx - 30, 40);
    ctx.fillStyle = p.beard; ctx.fill();
    ctx.beginPath(); ctx.moveTo(mx - 30, 40); ctx.bezierCurveTo(mx - 16, 34, mx + 16, 34, mx + 30, 40); ctx.strokeStyle = INK; ctx.lineWidth = G.lw * 0.9; ctx.stroke();
    ctx.strokeStyle = p.beardShade; ctx.lineWidth = G.lw * 0.6;
    for (let k = -3; k <= 3; k++) { if (!k) continue; ctx.beginPath(); ctx.moveTo(mx + k * 7, 28); ctx.lineTo(mx + k * 8.5, 35); ctx.stroke(); } }
}

export function headMilo(ctx, f, { hero = true } = {}) {
  const p = MILO, t = f.turn, fx = t * 14;
  if (t > -0.3) ear(ctx, -52 + fx * 0.6, 6, 1, p.skin, p.skinShade);
  if (t < 0.3) ear(ctx, 52 + fx * 0.6, 6, 1, p.skin, p.skinShade);
  // long gentle oval
  ctx.beginPath(); ctx.moveTo(0, -66);
  ctx.bezierCurveTo(36, -66, 52, -36, 51, 4); ctx.bezierCurveTo(50, 44, 30, 66, 0, 66);
  ctx.bezierCurveTo(-30, 66, -50, 44, -51, 4); ctx.bezierCurveTo(-52, -36, -36, -66, 0, -66); ctx.closePath();
  fs(ctx, p.skin);
  ctx.save(); ctx.clip(); ell(ctx, -Math.sign(t) * 52, 14, 20, 52); ctx.fillStyle = `rgba(170,110,80,${0.28 * Math.min(1, Math.abs(t) * 2)})`; ctx.fill();
  // cheek blush (polite)
  ell(ctx, fx - 30, 26, 10, 6); ctx.fillStyle = 'rgba(214,120,110,0.25)'; ctx.fill();
  ell(ctx, fx + 30, 26, 10, 6); ctx.fill();
  ctx.restore();
  // grey hair: neat side part, short sides
  ctx.beginPath(); ctx.moveTo(-53, 0);
  ctx.bezierCurveTo(-58, -50, -30, -76, 4, -74); ctx.bezierCurveTo(38, -74, 58, -50, 53, 0);
  ctx.bezierCurveTo(49, -22, 44, -36, 30, -44); ctx.bezierCurveTo(10, -36, -16, -46, -14 + fx * 0.3, -52);
  ctx.bezierCurveTo(-28, -42, -46, -28, -53, 0); ctx.closePath();
  fs(ctx, p.hair);
  ctx.strokeStyle = p.hairShade; ctx.lineWidth = G.lw * 0.8;
  ctx.beginPath(); ctx.moveTo(-14 + fx * 0.3, -52); ctx.quadraticCurveTo(-10, -66, 8, -70); ctx.stroke();
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-4 + i * 12, -60 + i * 2); ctx.quadraticCurveTo(10 + i * 12, -62 + i * 4, 18 + i * 10, -52 + i * 5); ctx.stroke(); }
  const ex = 22, ey = 2, eyeW = 1 - Math.abs(t) * 0.2;
  const eR = [fx - ex - t * 3, ey], eL = [fx + ex - t * 3, ey];
  if (hero) {
    eyeHero(ctx, eR[0], eR[1], 12.5 * (t > 0 ? eyeW : 1), 12.5, f, 'R', p);
    eyeHero(ctx, eL[0], eL[1], 12.5 * (t < 0 ? eyeW : 1), 12.5, f, 'L', p);
  }
  brows(ctx, fx - t * 3, -22, 22, f, 19, G.lw * 1.8, p.brow);
  nose(ctx, fx + t * 4, 22, t, 8, p.skinShade);
  // round glasses: thin frame, faint lens tint, glint kept on the outer rim (away from the pupils)
  for (const [x, y] of [eR, eL]) {
    ell(ctx, x, y, 19, 18);
    ctx.strokeStyle = p.frame; ctx.lineWidth = G.lw * 0.95; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 17, -0.85, -0.45); ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(eR[0] + 19, ey - 3); ctx.quadraticCurveTo(fx - t * 3, ey - 9, eL[0] - 19, ey - 3);
  ctx.strokeStyle = p.frame; ctx.lineWidth = G.lw * 0.95; ctx.stroke();
  mouth(ctx, fx + t * 4, 40, f, p, 12);
  // the tear: a drop sliding from the left eye's lower lid down the cheek (character's left = screen right)
  if (f.tear >= 0) {
    const u = clamp(f.tear), sx = eL[0] + 6, sy = ey + 12;
    const tx = sx + 3 * u, ty = sy + 44 * u * u + 6 * u;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx + 2, (sy + ty) / 2, tx, ty);
    ctx.strokeStyle = 'rgba(205,232,245,0.8)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(tx, ty - 5); ctx.bezierCurveTo(tx + 3.8, ty, tx + 3.8, ty + 4.2, tx, ty + 4.2); ctx.bezierCurveTo(tx - 3.8, ty + 4.2, tx - 3.8, ty, tx, ty - 5);
    ctx.fillStyle = 'rgba(214,238,250,0.95)'; ctx.fill(); ctx.strokeStyle = 'rgba(80,120,140,0.7)'; ctx.lineWidth = 0.7; ctx.stroke();
    ell(ctx, tx - 1, ty + 0.5, 0.9, 1.3); ctx.fillStyle = '#fff'; ctx.fill();
  }
  return { eyeR: eR, eyeL: eL };
}

// ------------------------------------------------------------------ the paper stack
const SHEETS = rngList(4242, 200);
// Drawn with its bottom centre at (0,0). wobble: 0..1 amount; t: time for wobble phase.
export function paperStack(ctx, { w = 150, h = 175, wobble = 0, t = 0, note = true, sheets = 34 } = {}) {
  const sh = h / sheets;
  for (let i = 0; i < sheets; i++) {
    const y = -(i + 1) * sh;
    const lean = Math.sin(t * 9 + i * 0.35) * wobble * (i / sheets) * 9;
    const off = (SHEETS[i] - 0.5) * 7 + lean;
    ctx.beginPath(); ctx.rect(-w / 2 + off, y, w + (SHEETS[i + 50] - 0.5) * 4, sh + 0.6);
    ctx.fillStyle = i % 2 ? '#f5efe2' : '#ebe3d2'; ctx.fill();
    ctx.strokeStyle = 'rgba(58,43,37,0.55)'; ctx.lineWidth = G.lw * 0.45; ctx.stroke();
  }
  // outline of the whole block
  const topLean = Math.sin(t * 9 + sheets * 0.35) * wobble * 9;
  ctx.beginPath(); ctx.moveTo(-w / 2 - 3, 0); ctx.lineTo(-w / 2 - 3 + topLean, -h); ctx.lineTo(w / 2 + 3 + topLean, -h); ctx.lineTo(w / 2 + 3, 0); ctx.closePath();
  ctx.strokeStyle = INK; ctx.lineWidth = G.lw; ctx.stroke();
  // top sheet face (slight perspective)
  ctx.beginPath(); ctx.moveTo(-w / 2 - 3 + topLean, -h); ctx.lineTo(-w / 2 + 6 + topLean, -h - 10); ctx.lineTo(w / 2 + 12 + topLean, -h - 10); ctx.lineTo(w / 2 + 3 + topLean, -h); ctx.closePath();
  fs(ctx, '#faf6ec');
  if (note) {
    const nx = topLean * 0.6 - 14, ny = -h * 0.6;
    ctx.save(); ctx.translate(nx, ny); ctx.rotate(-0.06 + Math.sin(t * 9) * wobble * 0.04);
    ctx.beginPath(); ctx.moveTo(-38, -28); ctx.lineTo(38, -28); ctx.lineTo(38, 22); ctx.quadraticCurveTo(22, 32, -38, 30); ctx.closePath();
    fs(ctx, '#f0cf4f', INK, G.lw * 0.8);
    ctx.fillStyle = '#2c2a6b'; ctx.font = '700 29px "Marker Felt", "Chalkboard SE", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('x400', 0, 2);
    ctx.restore();
  }
}

// ------------------------------------------------------------------ bodies
// DANA standing / walking. Origin = between the feet on the floor. Height ~ 570.
// pose: { face, walk (phase 0..1 per stride or null), carry (stack carried 0/1), stackWobble, t,
//         armsOut (0..1 for the slam), facing (+1 right, -1 left) }
export function drawDana(ctx, pose) {
  const p = DANA, f = pose.face, ph = pose.walk;
  const swing = ph == null ? 0 : Math.sin(ph * Math.PI * 2) * 22 * (pose.walkAmp ?? 1);
  const bob = ph == null ? 0 : -Math.abs(Math.cos(ph * Math.PI * 2)) * 7 * (pose.walkAmp ?? 1);
  ctx.save(); ctx.translate(0, bob);
  // legs
  const hipY = -255;
  for (const s of [-1, 1]) {
    const a = (s * swing) * D2R;
    const kx = Math.sin(a) * 130, ky = hipY + Math.cos(a) * 130;
    const fxp = kx + Math.sin(a * 0.6) * 125, fyp = ky + 125 - Math.abs(Math.sin(a)) * 6;
    limb(ctx, [[s * 18, hipY], [kx + s * 14, ky], [fxp + s * 12, Math.min(-6, fyp - bob)]], 36, s < 0 ? p.pantsShade : p.pants);
    rrect(ctx, fxp + s * 12 - 18, Math.min(-6, fyp - bob) - 8, 44, 18, 8); fs(ctx, p.shoe);
  }
  // torso: sweater
  ctx.beginPath(); ctx.moveTo(-58, -255);
  ctx.bezierCurveTo(-66, -330, -72, -400, -50, -432); ctx.lineTo(50, -432);
  ctx.bezierCurveTo(72, -400, 66, -330, 58, -255); ctx.closePath();
  fs(ctx, p.sweater);
  ctx.save(); ctx.clip(); ctx.fillStyle = p.sweaterShade; ctx.fillRect(-80, -275, 160, 22);
  ctx.strokeStyle = 'rgba(120,80,20,0.35)'; ctx.lineWidth = G.lw * 0.6;
  for (let x = -54; x < 60; x += 9) { ctx.beginPath(); ctx.moveTo(x, -275); ctx.lineTo(x, -255); ctx.stroke(); }
  ctx.restore();
  // neck + collar
  rrect(ctx, -16, -460, 32, 34, 8); fs(ctx, p.skin);
  ctx.beginPath(); ctx.ellipse(0, -432, 30, 10, 0, 0, Math.PI); fs(ctx, p.sweaterShade);
  // head
  ctx.save(); ctx.translate(0, -515); headDana(ctx, f); ctx.restore();
  // arms + stack: arms behind the stack, hands in front gripping its lower sides
  const out = pose.armsOut ?? 0, dir = pose.facing ?? 1;
  const sx0 = dir * 30 + out * dir * 60, sy0 = -268 - out * 30;
  const hands = [];
  for (const s of [-1, 1]) {
    const sx = s * 52, sy = -418;
    const hx = (pose.carry ? sx0 + s * 84 : s * 60 + out * dir * 60), hy = pose.carry ? sy0 - 22 : -250 - out * 70;
    const ex = sx + s * 22 + out * dir * 20, ey = -330 - out * 30;
    limb(ctx, [[sx, sy], [ex, ey], [hx, hy]], 30, s < 0 ? p.sweaterShade : p.sweater);
    hands.push([hx, hy]);
  }
  if (pose.carry) {
    ctx.save(); ctx.translate(sx0, sy0);
    paperStack(ctx, { wobble: pose.stackWobble ?? 0, t: pose.t ?? 0, note: true });
    ctx.restore();
  }
  for (const [hx, hy] of hands) { ell(ctx, hx, hy, 13, 15); fs(ctx, p.skin); }
  ctx.restore();
}

// Greg's throwing arm in his local (pre-lean) frame. k: 0 rest, ->0.55 wind-up, 0.6 release, ->1 follow-through.
export function gregArm(k) {
  const ua = -60 + 110 * Math.sin(Math.PI * clamp(k)) - (k > 0.55 ? 40 * (k - 0.55) : 0);
  const shoulder = [-74, -212];
  const elbow = [shoulder[0] - 70 * Math.cos(ua * D2R), shoulder[1] - 70 * Math.sin(ua * D2R) + 60];
  const fa = ua + 50 + 60 * clamp((k - 0.4) * 3);
  const hand = [elbow[0] - 72 * Math.cos(fa * D2R), elbow[1] - 72 * Math.sin(fa * D2R)];
  return { shoulder, elbow, hand };
}
// Hand position in world-relative coordinates (after the lean rotation), for ball hand-off.
export function gregHandOffset(k, lean = 0.12) {
  const h = gregArm(k).hand;
  return [h[0] * Math.cos(lean) - h[1] * Math.sin(lean), h[0] * Math.sin(lean) + h[1] * Math.cos(lean)];
}
// GREG seated, leaning back. Origin = seat (hip). pose: { face, toss (0..1 arm phase), lean }
export function drawGreg(ctx, pose) {
  const p = GREG, f = pose.face, lean = pose.lean ?? 0.12;
  ctx.save(); ctx.rotate(lean);
  // torso: turtleneck under blazer
  ctx.beginPath(); ctx.moveTo(-88, 0);
  ctx.bezierCurveTo(-96, -90, -100, -190, -72, -232); ctx.lineTo(72, -232);
  ctx.bezierCurveTo(100, -190, 96, -90, 88, 0); ctx.closePath();
  fs(ctx, p.blazer);
  ctx.beginPath(); ctx.moveTo(-34, -232); ctx.lineTo(34, -232); ctx.lineTo(22, -40); ctx.lineTo(-22, -40); ctx.closePath();
  fs(ctx, p.turtle);
  // lapels
  ctx.beginPath(); ctx.moveTo(-34, -232); ctx.lineTo(-52, -150); ctx.lineTo(-22, -40); fs(ctx, p.blazerShade);
  ctx.beginPath(); ctx.moveTo(34, -232); ctx.lineTo(52, -150); ctx.lineTo(22, -40); fs(ctx, p.blazerShade);
  // turtleneck collar
  rrect(ctx, -32, -262, 64, 40, 14); fs(ctx, p.turtle);
  ctx.strokeStyle = p.turtleShade; ctx.lineWidth = G.lw * 0.7;
  for (let y = -254; y < -226; y += 7) { ctx.beginPath(); ctx.moveTo(-28, y); ctx.lineTo(28, y); ctx.stroke(); }
  // resting arm (character's left = screen right when facing left)
  limb(ctx, [[74, -210], [104, -120], [70, -70]], 40, p.blazerShade);
  ell(ctx, 66, -66, 16, 15); fs(ctx, p.skin);
  // head
  ctx.save(); ctx.translate(0, -330); headGreg(ctx, f); ctx.restore();
  const { shoulder, elbow, hand } = gregArm(pose.toss ?? 0);
  limb(ctx, [shoulder, elbow, hand], 40, p.blazer);
  ell(ctx, hand[0], hand[1], 16, 15); fs(ctx, p.skin);
  ctx.restore();
  return { hand: [hand[0] * Math.cos(lean) - hand[1] * Math.sin(lean), hand[0] * Math.sin(lean) + hand[1] * Math.cos(lean)] };
}

// MILO seated behind a desk, facing camera. Origin = seat (hip). pose: { face, handsY, tidy }
export function drawMilo(ctx, pose) {
  const p = MILO, f = pose.face;
  // torso
  ctx.beginPath(); ctx.moveTo(-74, 0);
  ctx.bezierCurveTo(-80, -90, -86, -170, -62, -212); ctx.lineTo(62, -212);
  ctx.bezierCurveTo(86, -170, 80, -90, 74, 0); ctx.closePath();
  fs(ctx, p.cardigan);
  // shirt V
  ctx.beginPath(); ctx.moveTo(-30, -212); ctx.lineTo(30, -212); ctx.lineTo(0, -120); ctx.closePath(); fs(ctx, p.shirt);
  // cardigan edges + buttons + knit shade
  ctx.beginPath(); ctx.moveTo(-30, -212); ctx.lineTo(0, -120); ctx.lineTo(0, 0); ctx.strokeStyle = INK; ctx.lineWidth = G.lw; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(30, -212); ctx.lineTo(0, -120); ctx.stroke();
  for (let i = 0; i < 3; i++) { ell(ctx, -7, -100 + i * 34, 4.5, 4.5); fs(ctx, '#d9cfb8', INK, G.lw * 0.6); }
  ctx.fillStyle = 'rgba(40,60,30,0.18)'; ctx.fillRect(-74, -212, 22, 212);
  // collar points
  ctx.beginPath(); ctx.moveTo(-26, -214); ctx.lineTo(-6, -190); ctx.lineTo(-2, -214); fs(ctx, p.shirt);
  ctx.beginPath(); ctx.moveTo(26, -214); ctx.lineTo(6, -190); ctx.lineTo(2, -214); fs(ctx, p.shirt);
  // neck
  rrect(ctx, -15, -236, 30, 28, 8); fs(ctx, p.skin);
  // bow tie
  ctx.beginPath(); ctx.moveTo(0, -206); ctx.lineTo(-24, -220); ctx.lineTo(-24, -192); ctx.closePath(); fs(ctx, p.bow);
  ctx.beginPath(); ctx.moveTo(0, -206); ctx.lineTo(24, -220); ctx.lineTo(24, -192); ctx.closePath(); fs(ctx, p.bow);
  rrect(ctx, -6, -213, 12, 14, 3); fs(ctx, p.bowShade);
  // head
  ctx.save(); ctx.translate(pose.headX ?? 0, -300 + (pose.headY ?? 0)); ctx.rotate(pose.headTilt ?? 0);
  const eyes = headMilo(ctx, f, { hero: true });
  ctx.restore();
  // arms resting forward onto the desk (hands drawn by the desk pass via milohands)
  const hy = pose.handsY ?? -96;
  limb(ctx, [[-66, -196], [-86, -120], [-50 + (pose.tidy ?? 0) * -6, hy]], 34, p.cardiganShade);
  limb(ctx, [[66, -196], [86, -120], [50 + (pose.tidy ?? 0) * 6, hy]], 34, p.cardigan);
  return { eyes, headOffset: [pose.headX ?? 0, -300 + (pose.headY ?? 0)] };
}
export function miloHands(ctx, pose) {
  const hy = pose.handsY ?? -96, tidy = pose.tidy ?? 0;
  for (const s of [-1, 1]) { ell(ctx, s * (50 + tidy * 6), hy + 4, 15, 11); fs(ctx, MILO.skin); }
}
