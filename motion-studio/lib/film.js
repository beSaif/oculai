// The film: every pose, camera move and overlay as a pure function of t.
// paint(ctx, t) draws exactly one frame. No timers, no state between calls.
import { clamp, lerp, smooth, unlerp, spring, track, track2, ring, blip, fbm, noise1, mulberry32, hash1 } from './motion.js';
import { G, INK, face, drawDana, drawGreg, drawMilo, miloHands, paperStack, gregHandOffset, MILO } from './rigs.js';
import { FLOOR, LAYOUT, drawBackground, drawBackWall, drawFurnitureBack, drawPartition, drawGregDesk, drawMiloDesk, drawMiloMonitor, paperBall } from './set.js';

export const W = 1920, H = 1080;
let T, V, IMG = {}, GRAIN = [];
const FONT_UI = '"Avenir Next", "Helvetica Neue", sans-serif';
const FONT_DISPLAY = 'Futura, "Avenir Next", sans-serif';
const ACCENT = '#e0a93a';

export function setTimeline(timeline) { T = timeline; }
export function init({ timeline, voices, images }) {
  T = timeline; V = voices; IMG = images;
  // grain tiles: seeded, built once; which tile is used is a pure function of the frame index
  GRAIN = [];
  for (let k = 0; k < 6; k++) {
    const c = new OffscreenCanvas(256, 256), g = c.getContext('2d'), id = g.createImageData(256, 256), r = mulberry32(1000 + k);
    for (let i = 0; i < id.data.length; i += 4) { const v = 128 + (r() - 0.5) * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; }
    g.putImageData(id, 0, 0); GRAIN.push(c);
  }
}
const E = () => T.events;
const sceneAt = t => T.scenes.find(s => t >= s.start && t < s.end) || T.scenes[T.scenes.length - 1];

// ------------------------------------------------------------------ lip sync
// Mouth-open value from the line's per-frame amplitude envelope, interpolated and lightly smoothed.
export function speech(id, t) {
  const L = T.lines[id], v = V[id];
  const u = (t - L.at) * T.fps;
  if (u < 0 || u > v.env.length) return 0;
  const at = k => v.env[clamp(Math.floor(k), 0, v.env.length - 1)] || 0;
  const i = Math.floor(u), fr = u - i;
  const a = lerp(at(i), at(i + 1), fr), b = (at(i - 1) + at(i + 2)) / 2;
  return clamp(Math.pow(a * 0.7 + b * 0.3, 0.75));
}
const talking = (id, t) => t >= T.lines[id].at && t <= T.lines[id].at + T.lines[id].dur;

// natural blinks at seeded times (pure): returns 0..1 closure
function blinks(seed, t, every = 3.1) {
  const k = Math.floor(t / every), off = hash1(seed, k) * (every - 0.4), t0 = k * every + off;
  return blip(t, t0, 0.16);
}

// ------------------------------------------------------------------ Dana
const WALK = () => T.walk;
// Constant speed, then a short deceleration into her stop by the door.
export function walkX(t) {
  const { start, stop, startX, endX } = WALK();
  const Tt = stop - start, tb = Tt - 0.35, L = endX - startX;
  const v = L / (tb + (Tt - tb) / 2);
  const u = clamp(t - start, 0, Tt);
  if (u <= tb) return startX + v * u;
  const d = u - tb, dec = v / (Tt - tb);
  return startX + v * tb + v * d - 0.5 * dec * d * d;
}
export function walkPhase(t) { // cycles; one cycle = two steps of `period` each at full speed
  const { start, stop, startX, endX, period } = WALK();
  const Tt = stop - start, tb = Tt - 0.35, v = (endX - startX) / (tb + (Tt - tb) / 2);
  return (walkX(t) - startX) / (v * period * 2);
}
// footstep contact times (for sound): each half cycle
export function footsteps() {
  const out = []; let last = 0;
  for (let t = 0; t < WALK().stop + 0.01; t += 1 / 480) { const n = Math.floor(walkPhase(t) * 2 + 0.25); if (n > last) { out.push(+t.toFixed(3)); last = n; } }
  // Dana's exit and entrance at Milo's desk
  for (let t = E().danaIn; t < E().danaIn + 0.3; t += 0.15) out.push(+t.toFixed(3));
  for (let t = E().slam + 0.25; t < E().slam + 0.95; t += 0.24) out.push(+t.toFixed(3));
  return out;
}

function danaState(t) {
  const e = E(), s = sceneAt(t).id;
  const base = { blinkL: 0.32, blinkR: 0.32, browH: -0.25, mouthW: 0.8 };
  const nb = blinks(11, t) * 0.68;
  if (s === 's1_hook' || s === 's2_walk') {
    const x = walkX(t), moving = t < WALK().stop;
    // a quick deadpan glance at the lens right after the reveal
    const g = clamp(spring(t - 1.12, 'snappy') - spring(t - 1.78, 'snappy'));
    const f = face({ ...base, turn: lerp(0.5, 0.22, g), pupilX: lerp(0.65, -0.05, g), pupilY: 0.05, blinkL: base.blinkL + nb, blinkR: base.blinkR + nb });
    return { x, pose: { face: f, carry: 1, walk: moving ? walkPhase(t) : null, walkAmp: moving ? clamp((WALK().stop - t) / 0.3, 0.2, 1) : 0, stackWobble: moving ? 1 : 0.3, t, facing: 1 } };
  }
  if (s === 's3_greg' || s === 's4_dana_look') {
    const look = spring(t - e.lensLook, 'snappy');
    const slow = Math.max(blip(t, e.slowBlink, 0.62), blip(t, e.bankLand, 0.14) * 0.9);
    const sp = talking('dana', t) ? speech('dana', t) : 0;
    const f = face({ ...base, turn: lerp(0.55, 0.18, look), pupilX: lerp(0.75, 0.0, look), pupilY: lerp(-0.05, 0.05, look),
      blinkL: Math.max(base.blinkL + (s === 's3_greg' ? nb : 0), slow), blinkR: Math.max(base.blinkR + (s === 's3_greg' ? nb : 0), slow),
      browH: lerp(-0.25, -0.4, look), mouthOpen: sp * 0.85, mouthW: 0.8 + sp * 0.15 });
    return { x: LAYOUT.innerDoorX, pose: { face: f, carry: 1, walk: null, stackWobble: 0.15, t, facing: 1 } };
  }
  if (s === 's5_milo' && t < e.slam + 1.2) {
    // walks in from the right, drops the stack, walks back out
    const tin = e.danaIn, tStop = e.slam - 0.13, xStop = 2100;
    let x, walk = null, facing = -1, carry = 1, armsOut = 0;
    if (t < tStop) { const u = clamp((t - tin) / (tStop - tin)); x = lerp(2420, xStop, 1 - (1 - u) * (1 - u)); walk = (t - tin) * 2.4; }
    else if (t < e.slam + 0.22) { x = xStop; armsOut = clamp(spring(t - tStop, 'snappy')); carry = t < e.slam ? 1 : 0; }
    else { const u = clamp((t - e.slam - 0.22) / 0.75); x = lerp(xStop, 2560, u * u); walk = (t - e.slam) * 2.4; facing = 1; carry = 0; armsOut = 0; }
    const f = face({ ...base, turn: facing < 0 ? -0.5 : 0.5, pupilX: facing < 0 ? -0.7 : 0.7, blinkL: base.blinkL + nb, blinkR: base.blinkR + nb });
    return { x, pose: { face: f, carry, walk, walkAmp: 1, stackWobble: 0.4, t, facing, armsOut } };
  }
  return null;
}

// ------------------------------------------------------------------ Greg + paper balls
function throws() {
  const e = E();
  return [
    { release: e.swish - 0.4, kind: 'swish' },
    { release: e.toss2, kind: 'swish' },
    { release: e.bankToss, kind: 'bank' },
    { release: e.rimToss + 0.22, kind: 'rim' },
  ];
}
function tossK(t) { // arm phase from the nearest throw
  let k = 0;
  for (const th of throws()) {
    const r = th.release;
    if (t >= r - 0.38 && t < r) k = Math.max(k, 0.6 * smooth((t - (r - 0.38)) / 0.38));
    else if (t >= r && t < r + 0.22) k = Math.max(k, lerp(0.6, 1, smooth((t - r) / 0.22)));
    else if (t >= r + 0.22 && t < r + 0.62) k = Math.max(k, lerp(1, 0, smooth((t - r - 0.22) / 0.4)));
  }
  return k;
}
const gregPos = () => [LAYOUT.greg.x, LAYOUT.greg.hipY];
// top of Dana's stack while she stands in Greg's doorway (matches paperStack's lean)
const danaStackTop = t => [LAYOUT.innerDoorX + 30 + Math.sin(t * 9 + 34 * 0.35) * 0.15 * 9 + 22, FLOOR - 268 - 175 - 10 - 13];
const releasePoint = () => { const o = gregHandOffset(0.6); return [gregPos()[0] + o[0], gregPos()[1] + o[1]]; };
// ballistic arc from p0 to p1 over dur with an apex `h` above the higher end
function arc(p0, p1, u, h) {
  const top = Math.min(p0[1], p1[1]) - h;
  // quadratic through p0, apex-ish, p1: y(u) = (1-u)^2 y0 + 2u(1-u) yc + u^2 y1 with yc chosen to reach `top`
  const yc = 2 * top - (p0[1] + p1[1]) / 2;
  return [lerp(p0[0], p1[0], u), (1 - u) * (1 - u) * p0[1] + 2 * u * (1 - u) * yc + u * u * p1[1]];
}
export function balls(t) {
  const out = [], { x: hx, rimY, rimR } = LAYOUT.hoop, e = E();
  throws().forEach((th, i) => {
    const r = th.release, p0 = releasePoint();
    if (t >= r - 0.38 && t < r) { const k = tossK(t), o = gregHandOffset(k); out.push({ p: [gregPos()[0] + o[0], gregPos()[1] + o[1] - 6], rot: 0, seed: i }); return; }
    if (th.kind === 'bank') {
      const board = [hx + 38, rimY - 62], top = danaStackTop(t);
      if (t >= r && t < e.bank) out.push({ p: arc(p0, board, (t - r) / (e.bank - r), 110), rot: (t - r) * 14, seed: i });
      else if (t >= e.bank && t < e.bankLand) out.push({ p: arc(board, top, (t - e.bank) / (e.bankLand - e.bank), 150), rot: 4 + (t - e.bank) * 9, seed: i, front: true });
      else if (t >= e.bankLand && t < 13.0) { const sq = ring(t, e.bankLand, { freq: 8, decay: 9, amp: 6 }); out.push({ p: [top[0], top[1] - Math.abs(sq)], rot: 4.6, seed: i, front: true, resting: true }); }
      return;
    }
    if (th.kind === 'swish') {
      const fl = 0.36, rimP = [hx, rimY - 6];
      if (t >= r && t < r + fl) out.push({ p: arc(p0, rimP, (t - r) / fl, 150), rot: (t - r) * 14, seed: i });
      else if (t >= r + fl && t < r + fl + 0.3) { const u = (t - r - fl) / 0.3; out.push({ p: [hx, lerp(rimY - 6, FLOOR - 112, u * u)], rot: 3, seed: i, inNet: u }); }
    } else {
      const fl = e.rim - r, rimP = [hx + rimR - 4, rimY - 10];
      if (t >= r && t < e.rim) out.push({ p: arc(p0, rimP, (t - r) / fl, 140), rot: (t - r) * 14, seed: i });
      else if (t >= e.rim && t < e.rim + 0.62) out.push({ p: arc(rimP, [hx + 230, FLOOR - 14], (t - e.rim) / 0.62, 120), rot: 5 + (t - e.rim) * 10, seed: i });
      else if (t >= e.rim + 0.62) { const u = t - e.rim - 0.62; out.push({ p: [hx + 230 + 60 * (1 - Math.exp(-u * 3)), FLOOR - 14 - Math.abs(Math.sin(u * 9)) * 26 * Math.exp(-u * 5)], rot: 6 + u * 4, seed: i }); }
    }
  });
  return out;
}
function gregState(t) {
  const s = sceneAt(t).id;
  if (s !== 's3_greg' && s !== 's4_dana_look') return null;
  const b = balls(t).find(x => !x.inNet && !x.resting);
  // eyes on the ball/hoop, never on Dana
  const target = b ? b.p : [LAYOUT.hoop.x, LAYOUT.hoop.rimY];
  const head = [gregPos()[0] - 40, gregPos()[1] - 330];
  const dx = target[0] - head[0], dy = target[1] - head[1], d = Math.hypot(dx, dy);
  const sp = talking('greg', t) ? speech('greg', t) : 0;
  const nb = blinks(23, t, 3.6);
  const rimFace = spring(t - E().rim, 'snappy'); // tiny wince when it clangs
  const f = face({ turn: -0.55, pupilX: clamp(dx / d * 1.1, -1, 1), pupilY: clamp(dy / d * 1.1, -1, 1), browH: 0.7 + sp * 0.3 - rimFace * 0.4, browA: rimFace * 0.4,
    mouthCurve: lerp(0.7, 0.1, rimFace), mouthW: 1.15 + sp * 0.1, mouthOpen: sp * 0.95, blinkL: nb, blinkR: nb });
  return { pose: { face: f, toss: tossK(t), lean: 0.12 + Math.sin(t * 1.7) * 0.05 + Math.sin(t * 0.9) * 0.02 } };
}

// ------------------------------------------------------------------ the stack on Milo's desk + mug
function stackOnDesk(t) {
  const e = E();
  if (t < e.slam - 0.03) return null;
  const fall = clamp((t - (e.slam - 0.03)) / 0.03);
  const y = lerp(600, LAYOUT.miloDesk[2], fall * fall);
  const squash = 1 - 0.12 * (1 - spring(t - e.slam, 'heavy')) * (t >= e.slam ? 1 : 0); // heavy spring settle
  const tidy = spring(t - e.tidy - 0.2, 'snappy');
  return { x: LAYOUT.stackOnDesk.x, y, squash: t >= e.slam ? squash : 1, wobble: clamp(0.9 * Math.exp(-(t - e.slam) * 2.2)) * (1 - tidy) + 0.0, t };
}
function sheet(ctx, t) {
  const e = E(), u = clamp((t - e.sheet) / (e.sheetLand - e.sheet));
  const x0 = LAYOUT.stackOnDesk.x, y0 = LAYOUT.miloDesk[2] - 178;
  const slide = clamp(u / 0.25), fall = clamp((u - 0.25) / 0.75);
  const x = x0 + slide * 70 + fall * 140 + Math.sin(fall * 9) * 26 * fall;
  const y = y0 + fall * fall * (FLOOR - 6 - y0);
  const rot = slide * 0.15 + Math.sin(fall * 8) * 0.6 * (1 - fall * 0.6) + (u >= 1 ? 0 : 0);
  ctx.save(); ctx.translate(x, y); ctx.rotate(u >= 1 ? 0.04 : rot); ctx.scale(1, u >= 1 ? 0.18 : 0.35 + 0.65 * Math.abs(Math.cos(fall * 7)));
  ctx.beginPath(); ctx.rect(-74, -48, 148, 96); ctx.fillStyle = '#f7f2e6'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = G.lw * 0.7; ctx.stroke();
  ctx.strokeStyle = 'rgba(58,43,37,0.35)'; ctx.lineWidth = 2; for (let k = -30; k < 40; k += 14) { ctx.beginPath(); ctx.moveTo(-58, k); ctx.lineTo(40, k); ctx.stroke(); }
  ctx.restore();
}
function mugState(t) {
  const e = E(), u = t - e.slam;
  if (u < 0) return { mugY: 0, mugRot: 0, penY: 0 };
  const air = 0.26, jump = u < air ? -4 * 46 * (u / air) * (1 - u / air) : 0;
  const land = u >= air ? ring(t, e.slam + air, { freq: 7, decay: 9, amp: 0.12 }) : 0;
  const pen = u < 0.18 ? -4 * 22 * (u / 0.18) * (1 - u / 0.18) : 0;
  return { mugY: jump, mugRot: (u < air ? -0.25 * Math.sin(Math.PI * u / air) : 0) + land, penY: pen };
}

// ------------------------------------------------------------------ Milo
function miloState(t) {
  const e = E(), s = sceneAt(t).id;
  if (s === 's1_hook' || s === 's3_greg' || s === 's4_dana_look' || s === 's8_reveal') return null;
  let f, pose = {};
  const nb = blinks(37, t, 3.4);
  if (s === 's2_walk') {
    const dx = walkX(t) - LAYOUT.milo.x;
    const watch = smooth(unlerp(-700, -250, dx));
    f = face({ turn: lerp(-0.25, 0.3, watch), pupilX: lerp(-0.7, clamp(dx / 300, -1, 1), watch), pupilY: lerp(0.3, -0.05, watch), mouthCurve: 0.45, browH: lerp(0, 0.35, watch), blinkL: nb, blinkR: nb });
    return { pose: { face: f } };
  }
  // S5 onwards
  const flinch = ring(t, e.slam, { freq: 6, decay: 8, amp: 1 });
  const grin = spring(t - (e.slam + 0.5), 'snappy');
  const stiff = spring(t - 18.8, 'soft');
  const sp = talking('milo', t) ? speech('milo', t) : 0;
  const danaGone = spring(t - (e.slam + 0.7), 'soft');
  const lens = spring(t - e.lens2, 'snappy');
  const twitch = blip(t, e.twitch1, 0.15) + blip(t, e.twitch2, 0.15);
  const wet = s === 's5_milo' ? 0 : spring(t - e.well, 'soft');
  const slamBlink = blip(t, e.slam, 0.16);
  // where he looks: at Dana (right), then the stack (down-right), finally the lens
  let px = 0.8, py = 0;
  if (t > e.danaIn) { px = 0.75; py = 0.05; }
  if (t > e.slam) { px = lerp(0.75, 0.55, danaGone); py = lerp(0.05, 0.4, danaGone); }
  if (t > 16.8) { const k = spring(t - 16.8, 'snappy'); px = lerp(px, 0.6, k); py = lerp(py, 0.45, k); }
  px = lerp(px, 0, lens); py = lerp(py, 0, lens);
  const nbS = s === 's7_eye' ? 0 : nb * (1 - lens * 0.7);
  f = face({
    turn: lerp(lerp(0.25, 0.12, danaGone), 0, spring(t - 18.5, 'soft')),
    pupilX: px, pupilY: py,
    blinkL: clamp(Math.max(nbS, slamBlink) + twitch * 0.62), blinkR: clamp(Math.max(nbS, slamBlink)),
    lowerLidL: twitch * 0.55 + wet * 0.08, lowerLidR: wet * 0.08,
    browH: 0.15 + flinch * 0.5 + grin * 0.4 + stiff * 0.35, browA: grin * 0.55 + stiff * 0.45, browL: -twitch * 0.5,
    mouthW: lerp(1, 2.0, grin) + stiff * 0.28, mouthCurve: lerp(0.4, 1.0, grin) + stiff * 0.12,
    mouthOpen: grin > 0.3 ? 0.42 + sp * 0.5 : 0, teeth: grin > 0.3,
    wet, tear: t >= e.tear ? Math.pow(clamp((t - e.tear) / 1.8), 1.5) : -1,
  });
  const tremble = stiff * (Math.sin(t * 41) * 0.5 + Math.sin(t * 29) * 0.35) * (s === 's7_eye' ? 0 : 1);
  const reach = clamp(spring(t - e.tidy, 'snappy') - spring(t - e.tidy - 0.55, 'snappy'));
  pose = { face: f, headX: tremble, headY: flinch * -7, tidy: reach };
  return { pose, reach };
}
// Milo's head origin in world space (for the push-in and the eye zoom)
const miloHead = () => [LAYOUT.milo.x, LAYOUT.milo.hipY - 300];
// pupil centre of his right eye (screen-left), with head turn 0 and pupils centred
export const miloRightPupil = () => [miloHead()[0] - 22, miloHead()[1] + 2];

// ------------------------------------------------------------------ camera
// Single transform: centre (x,y) in world, zoom, roll. Handheld added in screen space.
export function camera(t) {
  const e = E(), s = sceneAt(t).id;
  let x, y, z, roll = 0;
  if (s === 's1_hook' || s === 's2_walk') {
    const dx = walkX(t);
    const off = track2(t, [30, 548], [[e.snapOut, [165, 572]], [2.0, [110, 600], 'soft'], [3.0, [-25, 600], 'soft']]);
    z = track(t, 4.1, [[e.snapOut, 2.1], [2.0, 1.5, 'soft']]);
    x = dx + off[0]; y = off[1];
  } else if (s === 's3_greg') {
    const s0 = sceneAt(t).start;
    // the operator gets distracted by Greg's game mid-sentence, then swings back to follow the bank shot onto Dana's stack
    const drift = { k: 7, c: 5.3 };
    [x, y] = track2(t, [4260, 592], [[s0 + 0.2, [4215, 586], 'soft'], [e.toss2 - 0.25, [4470, 545], drift], [e.bank - 0.12, [3935, 560]], [T.lines.greg.at - 0.05, [4745, 522]], [e.rim, [4142, 486]]]);
    z = track(t, 1.2, [[s0 + 0.2, 1.28, 'soft'], [e.toss2 - 0.25, 1.5, drift], [e.bank - 0.12, 1.55], [T.lines.greg.at - 0.05, 2.15], [e.rim, 3.1]]);
  } else if (s === 's4_dana_look') {
    [x, y] = track2(t, [4142, 486], [[e.whip1, [3632, 432]], [e.whip1 + 0.45, [3624, 424], 'soft']]);
    z = track(t, 3.1, [[e.whip1, 2.7], [e.whip1 + 0.45, 2.95, 'soft']]);
  } else if (s === 's5_milo' || s === 's6_pushin') {
    const creep = { k: 3, c: 3.6 }, push = { k: 2.0, c: 2.85 }; // both ~critically damped and slow
    const h = miloHead();
    [x, y] = track2(t, [3624, 424], [[e.whip2, [1835, 528]], [e.whip2 + 0.6, [1815, 516], 'soft'], [14.4, [1808, 500], creep], [e.pushStart, [h[0] + 6, h[1] + 10], push]]);
    z = track(t, 2.95, [[e.whip2, 2.02], [e.whip2 + 0.6, 2.12, 'soft'], [14.4, 2.34, creep], [e.pushStart, 5.3, push]]);
  } else if (s === 's7_eye') {
    const c0 = camera(23.999), z0 = c0.zRaw, zEnd = 640;
    const A = [miloRightPupil()[0] - 0.35, miloRightPupil()[1] + 0.5]; // clear patch of pupil, away from highlights
    const u = clamp((t - 24) / 1.9);
    z = z0 * Math.pow(zEnd / z0, Math.pow(u, 1.25));
    const keep = (z0 / z) * (1 - smooth(u));
    x = A[0] + (c0.xRaw - A[0]) * keep; y = A[1] + (c0.yRaw - A[1]) * keep;
  } else { x = 0; y = 0; z = 1; }
  // handheld: low-frequency noise in screen pixels, quieter when zoomed into the eye
  const calm = s === 's7_eye' ? 0.35 : 1;
  let hx = fbm(1, t * 0.55) * 13 * calm, hy = fbm(2, t * 0.5) * 9 * calm;
  roll = fbm(3, t * 0.4) * 0.007 * calm;
  // jolts: the slam, and a small bump on the rim snap
  const j = ring(t, e.slam, { freq: 10, decay: 8, amp: 26 }) + ring(t, e.rim, { freq: 12, decay: 12, amp: 7 });
  hy += j; roll += j * 0.0007;
  return { x: x - hx / z, y: y - hy / z, zoom: z, roll, xRaw: x, yRaw: y, zRaw: z };
}

function applyCamera(ctx, cam, scale) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.translate(W / 2, H / 2); ctx.rotate(cam.roll); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x, -cam.y);
}
function viewRect(cam) {
  const hw = (W / 2) / cam.zoom * 1.15, hh = (H / 2) / cam.zoom * 1.15;
  return { x0: cam.x - hw, x1: cam.x + hw, y0: cam.y - hh, y1: cam.y + hh };
}

// ------------------------------------------------------------------ world paint
function paintWorld(ctx, t, scale) {
  const cam = camera(t), view = viewRect(cam), e = E();
  ctx.save();
  applyCamera(ctx, cam, scale);
  G.lw = 3.2 / Math.sqrt(Math.max(1, cam.zoom));
  if (cam.zoom > 60) G.lw = 3.2 / Math.sqrt(60);
  drawBackground(ctx, view);
  drawBackWall(ctx, view);
  const rimWob = t > e.rim ? ring(t, e.rim, { freq: 9, decay: 6, amp: 1 }) : 0;
  const swishWob = throws().filter(th => th.kind === 'swish').reduce((a, th) => a + (t > th.release + 0.36 ? ring(t, th.release + 0.36, { freq: 6, decay: 7, amp: 0.4 }) : 0), 0);
  drawFurnitureBack(ctx, view, rimWob + swishWob);
  drawPartition(ctx, view);
  // Greg
  const g = gregState(t);
  if (g && view.x1 > 3600) { ctx.save(); ctx.translate(...gregPos()); drawGreg(ctx, g.pose); ctx.restore(); drawGregDesk(ctx); }
  else if (view.x1 > 3600 && view.x0 < 4400) drawGregDesk(ctx);
  // paper balls in flight
  const bl = balls(t);
  for (const b of bl) if (!b.front && (!b.inNet || b.inNet < 0.95)) paperBall(ctx, b.p[0], b.p[1], 14, b.seed, b.rot);
  // Milo, his desk, the stack on his desk
  const d = danaState(t), danaBehind = sceneAt(t).id === 's5_milo';
  if (view.x0 < 2200 && view.x1 > 1300) {
    const m = miloState(t);
    drawMiloMonitor(ctx);
    if (m) { ctx.save(); ctx.translate(LAYOUT.milo.x, LAYOUT.milo.hipY); drawMilo(ctx, m.pose); ctx.restore(); }
    if (d && danaBehind) { ctx.save(); ctx.translate(d.x, FLOOR); drawDana(ctx, d.pose); ctx.restore(); }
    drawMiloDesk(ctx, mugState(t));
    if (m) { ctx.save(); ctx.translate(LAYOUT.milo.x, LAYOUT.milo.hipY); miloHands(ctx, m.pose); ctx.restore(); }
    const st = stackOnDesk(t);
    if (st) { ctx.save(); ctx.translate(st.x, st.y); ctx.scale(1 + (1 - st.squash) * 0.5, st.squash); paperStack(ctx, { wobble: st.wobble, t: st.t, note: true }); ctx.restore(); }
    if (st && t >= E().sheet && t < 18.5) sheet(ctx, t);
    if (m && m.reach > 0.01) { // the tidy: his hand squares the stack's side
      ctx.save(); ctx.translate(lerp(LAYOUT.milo.x + 60, LAYOUT.stackOnDesk.x - 86, m.reach), LAYOUT.miloDesk[2] - 60 - m.reach * 20);
      ctx.beginPath(); ctx.ellipse(0, 0, 14, 17, 0, 0, Math.PI * 2); ctx.fillStyle = MILO.skin; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = G.lw; ctx.stroke(); ctx.restore();
    }
  }
  // Dana (front-most, except at Milo's desk where she stands behind it so the stack lands in front of her)
  if (d && !danaBehind) { ctx.save(); ctx.translate(d.x, FLOOR); drawDana(ctx, d.pose); ctx.restore(); }
  for (const b of bl) if (b.front) paperBall(ctx, b.p[0], b.p[1], 14, b.seed, b.rot);
  ctx.restore();
}

// ------------------------------------------------------------------ S8: iris-open onto the demo, then the end card
// Crop windows in demo.png pixels, 16:9, all inside x >= 452 (sidebar edge) and y <= 990
// (above the screenshot's photo cut-out). A: page header + counts. B: Amount / Issue / Decision.
const DEMO = { A: { x: 470, y: 0, w: 1760 }, B: { x: 1420, y: 150, w: 1380 } };
function demoWin(t) { const k = spring(t - E().pan, 'snappy'); const w = lerp(DEMO.A.w, DEMO.B.w, k); return { x: lerp(DEMO.A.x, DEMO.B.x, k), y: lerp(DEMO.A.y, DEMO.B.y, k), w, h: w * 9 / 16 }; }
function demoPan(t) { const d = demoWin(t); return d.x * (DEMO.A.w / d.w); }
function paintReveal(ctx, t, scale) {
  const e = E();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (t < e.iris) return;
  const r = 1500 * spring(t - e.iris, { k: 70, c: 15 });
  const win = demoWin(t);
  const sc = (1.015 + 0.07 * (1 - spring(t - e.iris, 'soft'))) * (W / win.w);
  const hx = fbm(5, t * 0.5) * 3, hy = fbm(6, t * 0.45) * 2;
  const cx = win.x + win.w / 2, cy = win.y + win.h / 2;
  ctx.save();
  ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.max(0.01, r), 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#fafafa'; ctx.fillRect(0, 0, W, H);
  ctx.translate(W / 2 + hx, H / 2 + hy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(IMG.demo, 0, 0);
  ctx.restore();
  // the iris ring around the opening, in Milo's iris colours, expanding past the frame
  if (r < 2400) irisRing(ctx, W / 2, H / 2, r, r * 0.62);
}
function irisRing(ctx, cx, cy, r, w) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r + w + 2000, 0, Math.PI * 2); ctx.arc(cx, cy, r, 0, Math.PI * 2, true); ctx.closePath(); ctx.clip('evenodd');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(cx, cy, r, cx, cy, r + w);
  g.addColorStop(0, '#b08b3c'); g.addColorStop(0.25, MILO.iris); g.addColorStop(0.8, '#4f6a36'); g.addColorStop(1, 'rgba(20,26,14,1)');
  ctx.beginPath(); ctx.arc(cx, cy, r + w, 0, Math.PI * 2); ctx.arc(cx, cy, r, 0, Math.PI * 2, true); ctx.fillStyle = g; ctx.fill('evenodd');
  const R = mulberry32(77);
  for (let i = 0; i < 520; i++) {
    const a = R() * Math.PI * 2, r0 = r + R() * w * 0.1, r1 = r + w * (0.35 + R() * 0.5), bend = (R() - 0.5) * 0.06;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.quadraticCurveTo(cx + Math.cos(a + bend) * (r0 + r1) / 2, cy + Math.sin(a + bend) * (r0 + r1) / 2, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(214,190,110,0.22)' : i % 3 === 1 ? 'rgba(30,45,20,0.22)' : 'rgba(150,176,98,0.2)';
    ctx.lineWidth = 0.6 + (r / 600) * R(); ctx.stroke();
  }
  ctx.beginPath();
  for (let i = 0; i <= 90; i++) { const a = i / 90 * Math.PI * 2, rr = r + w * (0.2 + (R() - 0.5) * 0.04); i ? ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
  ctx.strokeStyle = 'rgba(176,139,60,0.55)'; ctx.lineWidth = 2 + r * 0.008; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(10,8,5,0.9)'; ctx.lineWidth = 3 + r * 0.01; ctx.stroke();
  ctx.restore();
}
function paintEndCard(ctx, t, scale) {
  const e = E(), u = t - e.endCard;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = '#f1e9db'; ctx.fillRect(0, 0, W, H);
  const jolt = ring(t, e.endCard + 0.12, { freq: 11, decay: 10, amp: 6 });
  const drift = fbm(9, t * 0.5) * 3;
  ctx.translate(drift, jolt);
  // lockup: stamp-logo lands (snappy spring on the logo shape only), text cuts on
  const lx = 470, ly = 410, size = 262;
  const k = spring(u, 'snappy');
  ctx.save(); ctx.translate(lx + size / 2, ly + size / 2); ctx.rotate(lerp(-0.18, 0, k)); ctx.scale(lerp(1.45, 1, k), lerp(1.45, 1, k));
  ctx.drawImage(IMG.logo, -size / 2, -size / 2, size, size);
  ctx.restore();
  ctx.fillStyle = '#171717'; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.font = `700 196px ${FONT_DISPLAY}`; ctx.fillText('Oculai', lx + size + 56, ly + 188);
  ctx.font = `600 62px ${FONT_UI}`; ctx.fillStyle = '#3a2b25';
  ctx.fillText('400 documents. ', lx + size + 64, ly + 292);
  const w1 = ctx.measureText('400 documents. ').width;
  ctx.fillStyle = '#b8801c'; ctx.fillText('Decided.', lx + size + 64 + w1, ly + 292);
}

// ------------------------------------------------------------------ overlays (screen space, never blurred)
function subtitle(ctx, t) {
  for (const [id, L] of Object.entries(T.lines)) {
    if (t < L.at || t > L.at + L.dur + 0.15) continue;
    const text = V[id].subtitle, name = L.speaker;
    ctx.font = `600 46px ${FONT_UI}`;
    const nameW = (ctx.font = `700 40px ${FONT_UI}`, ctx.measureText(name + '  ').width);
    ctx.font = `600 46px ${FONT_UI}`;
    const tw = ctx.measureText(text).width, total = nameW + tw, x = W / 2 - total / 2, y = 1000;
    ctx.fillStyle = 'rgba(18,14,12,0.62)';
    ctx.beginPath(); ctx.roundRect(x - 26, y - 50, total + 52, 72, 12); ctx.fill();
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.font = `700 40px ${FONT_UI}`; ctx.fillStyle = ACCENT; ctx.fillText(name, x, y);
    ctx.font = `600 46px ${FONT_UI}`; ctx.fillStyle = '#fbf7ef'; ctx.fillText(text, x + nameW, y);
  }
}
function lowerThird(ctx, t) {
  const e = E();
  if (t < e.lowerThirdIn || t > e.lowerThirdOut) return;
  const k = clamp(spring(t - e.lowerThirdIn, 'snappy')), out = t > e.lowerThirdOut - 0.2 ? clamp((e.lowerThirdOut - t) / 0.2) : 1;
  const x = 96, y = 820, w = 540 * k * out;
  ctx.fillStyle = 'rgba(18,14,12,0.7)'; ctx.fillRect(x, y, w, 112);
  ctx.fillStyle = ACCENT; ctx.fillRect(x, y, 8, 112);
  if (k > 0.85 && out > 0.85) {
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = `700 52px ${FONT_DISPLAY}`; ctx.fillStyle = '#fbf7ef'; ctx.fillText('MILO', x + 30, y + 56);
    ctx.font = `600 37px ${FONT_UI}`; ctx.fillStyle = '#e9dfcd'; ctx.fillText('Accounts Payable', x + 30, y + 98);
  }
}
function stamp(ctx, t) {
  const e = E();
  if (t < e.stamp || t >= 2.0) return;
  ctx.save(); ctx.translate(1330, 250); ctx.rotate(-0.045);
  ctx.font = `700 52px ${FONT_DISPLAY}`; const hw = ctx.measureText('MONDAY 9:04 AM').width / 2 + 34;
  ctx.fillStyle = 'rgba(18,14,12,0.6)'; ctx.fillRect(-hw, -50, hw * 2, 100);
  ctx.strokeStyle = ACCENT; ctx.lineWidth = 6; ctx.strokeRect(-hw, -50, hw * 2, 100);
  ctx.fillStyle = '#fbf7ef'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('MONDAY 9:04 AM', 0, 3);
  ctx.restore();
}
function grain(ctx, t, amt = 0.07) {
  const fi = Math.round(t * T.fps), tile = GRAIN[fi % GRAIN.length];
  const ox = Math.floor(hash1(fi, 1) * 256), oy = Math.floor(hash1(fi, 2) * 256);
  ctx.save(); ctx.globalAlpha = amt; ctx.globalCompositeOperation = 'overlay';
  for (let y = -oy; y < H; y += 256) for (let x = -ox; x < W; x += 256) ctx.drawImage(tile, x, y);
  ctx.restore();
}
function vignette(ctx, a = 0.22) {
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 1.05);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(20,12,6,${a})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

// ------------------------------------------------------------------ motion blur
// Screen-space displacement of the frame's corners over one frame: drives how many
// sub-frame samples we average (a 180-degree shutter). Only whips and snaps get blurred.
function frameMotion(t) {
  const s = sceneAt(t).id;
  if (s === 's8_reveal') { const a = demoWin(t - 1 / 60), b = demoWin(t + 1 / 60); return Math.abs(a.x - b.x) * (W / b.w) + Math.abs(a.w - b.w) * 0.6; }
  const a = camera(t - 1 / 60), b = camera(t + 1 / 60);
  if (sceneAt(t - 1 / 60).id !== s || sceneAt(t + 1 / 60).id !== s) return 0;
  let m = 0;
  for (const [sx, sy] of [[0, 0], [W, 0], [0, H], [W, H], [W / 2, H / 2]]) {
    const wa = [(sx - W / 2) / a.zoom + a.x, (sy - H / 2) / a.zoom + a.y];
    const pb = [(wa[0] - b.x) * b.zoom + W / 2, (wa[1] - b.y) * b.zoom + H / 2];
    m = Math.max(m, Math.hypot(pb[0] - sx, pb[1] - sy));
  }
  return m;
}
let ACC = null, TMP = null;
function picture(ctx, t, scale) {
  const s = sceneAt(t).id;
  if (s === 's8_reveal') { if (t >= E().endCard) paintEndCard(ctx, t, scale); else paintReveal(ctx, t, scale); }
  else paintWorld(ctx, t, scale);
}

// ------------------------------------------------------------------ the frame
export function paint(ctx, t, scale = 1) {
  t = clamp(t, 0, T.duration - 1e-6);
  const m = frameMotion(t) * 0.5; // px moved during the open shutter
  const n = m > 6 ? Math.min(40, Math.ceil(m / 2.5)) : 1;
  if (n === 1) picture(ctx, t, scale);
  else {
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    if (!ACC || ACC.width !== cw) { ACC = new OffscreenCanvas(cw, ch); TMP = new OffscreenCanvas(cw, ch); }
    const a = ACC.getContext('2d'), b = TMP.getContext('2d');
    const s0 = sceneAt(t);
    for (let i = 0; i < n; i++) {
      const ts = clamp(t + ((i + 0.5) / n - 0.5) / T.fps * 0.5, s0.start, s0.end - 1e-4); // 180-degree shutter
      b.setTransform(1, 0, 0, 1, 0, 0); picture(b, ts, scale);
      a.globalAlpha = 1 / (i + 1); a.setTransform(1, 0, 0, 1, 0, 0); a.drawImage(TMP, 0, 0);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.drawImage(ACC, 0, 0);
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const s = sceneAt(t).id;
  if (s !== 's8_reveal') vignette(ctx, s === 's7_eye' ? 0.3 : 0.2);
  stamp(ctx, t); lowerThird(ctx, t); subtitle(ctx, t);
  grain(ctx, t, s === 's8_reveal' ? (t >= E().endCard ? 0.04 : 0.025) : 0.05);
}
export { sceneAt };
