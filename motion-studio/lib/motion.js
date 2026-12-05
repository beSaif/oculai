// Closed-form motion primitives. Every function here is a pure function of its inputs:
// no state, no clocks, no Math.random. Same t in, same value out.

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, u) => a + (b - a) * u;
export const smooth = u => { u = clamp(u); return u * u * (3 - 2 * u); };
export const unlerp = (a, b, x) => clamp((x - a) / (b - a));

// ---------------------------------------------------------------- springs
// Step response of a damped harmonic oscillator released at rest from 0 toward 1.
// x(t) solved analytically for under-, critically- and over-damped cases.
export function springStep(t, { k, c, m = 1 }) {
  if (t <= 0) return 0;
  const w0 = Math.sqrt(k / m), z = c / (2 * Math.sqrt(k * m));
  if (z < 1) {
    const wd = w0 * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + (z * w0 / wd) * Math.sin(wd * t));
  }
  if (z === 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  const s = Math.sqrt(z * z - 1), r1 = -w0 * (z - s), r2 = -w0 * (z + s);
  return 1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1);
}

// Presets named by the brief. `none` is a hard cut (used for text).
export const SPRINGS = {
  snappy: { k: 420, c: 30 },   // zeta ~0.73, settles ~0.3 s: snap zooms, whips, UI
  heavy: { k: 150, c: 13 },    // zeta ~0.53, weighty overshoot: the stack landing
  soft: { k: 30, c: 11 },      // zeta ~1.0, slow and creamy: drifts and push-ins
  pop: { k: 600, c: 22 },      // zeta ~0.45, bouncy: small props (mug, ball reactions)
  none: null,
};

export function spring(t, preset) {
  const p = typeof preset === 'string' ? SPRINGS[preset] : preset;
  if (!p) return t >= 0 ? 1 : 0;
  return springStep(t, p);
}

// A value with several targets over time: one spring per change, summed.
// changes: [[t0, target, preset?], ...] in time order. base: value before the first change.
export function track(t, base, changes, preset = 'snappy') {
  let v = base, prev = base;
  for (const [t0, target, p] of changes) {
    v += (target - prev) * spring(t - t0, p || preset);
    prev = target;
  }
  return v;
}

// Same for 2D points: changes [[t0, [x,y], preset?]].
export function track2(t, base, changes, preset = 'snappy') {
  return [
    track(t, base[0], changes.map(([a, b, p]) => [a, b[0], p]), preset),
    track(t, base[1], changes.map(([a, b, p]) => [a, b[1], p]), preset),
  ];
}

// A one-shot impulse that rings out: 0 at t0, kicks, decays. Pure.
export function ring(t, t0, { freq = 9, decay = 7, amp = 1 } = {}) {
  const u = t - t0;
  if (u < 0) return 0;
  return amp * Math.exp(-decay * u) * Math.sin(2 * Math.PI * freq * u);
}

// A quick blip 0 -> 1 -> 0 over `dur` seconds, sine shaped.
export function blip(t, t0, dur) {
  const u = (t - t0) / dur;
  return u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u);
}

// ---------------------------------------------------------------- seeded noise
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Hash an integer lattice point to [0,1) using a fresh mulberry32 stream (pure).
export const hash1 = (seed, i) => mulberry32((seed * 374761393 + i * 668265263) | 0)();

// Smooth 1D value noise in [-1, 1].
export function noise1(seed, x) {
  const i = Math.floor(x), fr = x - i, u = fr * fr * fr * (fr * (fr * 6 - 15) + 10);
  return lerp(hash1(seed, i), hash1(seed, i + 1), u) * 2 - 1;
}

// Low-frequency fractal noise (2 octaves): the handheld drift.
export const fbm = (seed, x) => noise1(seed, x) * 0.7 + noise1(seed + 17, x * 2.3) * 0.3;

// A deterministic RNG list, for static layouts (paper sheet offsets, iris fibres...).
export function rngList(seed, n) { const r = mulberry32(seed); return Array.from({ length: n }, () => r()); }
