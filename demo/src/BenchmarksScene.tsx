import type { CSSProperties } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { C, font } from './theme'

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const
const fade = (t: number, from: number, dur = 0.45) => interpolate(t, [from, from + dur], [0, 1], clamp)

const BOX_LG: CSSProperties = {
  background: C.surface,
  border: `4px solid ${C.ink}`,
  boxShadow: `10px 10px 0 ${C.ink}`,
}

const KAGGLE_ROWS = [
  { label: 'Apertus-8B-Artificialy (Ensemble)', score: 1.0, cost: 'Batch audit', fill: C.ink },
  { label: 'Apertus-8B-Artificialy (Single)', score: 0.99846, cost: '~$1.04/1k', fill: C.pay },
  { label: 'GPT-6.1 Sol (Cloud API)', score: 0.99838, cost: '$9.12/1k', fill: '#8a877d' },
  { label: 'Pure Local (CPU OCR only)', score: 0.98403, cost: '$0.84/1k', fill: C.pay },
  { label: 'Apertus-70B Base (2× GPU)', score: 0.82667, cost: '$14.48/1k', fill: '#8a877d' },
  { label: 'Apertus-8B Base', score: 0.5513, cost: '$1.15/1k', fill: '#b8b4a8' },
] as const

const PARETO_POINTS = [
  { label: 'Apertus-8B-Artificialy (0.987 · $0.84)', x: 0.84, y: 98.73, color: C.pay, dx: 0, dy: 72, anchor: 'start' as const, bold: true },
  { label: 'Haiku 5.5 (0.994 · $0.90)', x: 0.9, y: 99.41, color: '#2f2f2c', dx: 16, dy: -22, anchor: 'start' as const, bold: false },
  { label: 'Gemma-4-12B (0.974 · $1.94)', x: 1.94, y: 97.35, color: '#2f2f2c', dx: 20, dy: 22, anchor: 'start' as const, bold: false },
  { label: 'Apertus-8B Base (0.625 · $1.55)', x: 1.55, y: 62.45, color: '#8a877d', dx: 18, dy: 6, anchor: 'start' as const, bold: false },
  { label: 'Apertus-70B Base (0.897 · $14.39)', x: 14.39, y: 89.73, color: '#5d5a52', dx: 18, dy: 6, anchor: 'start' as const, bold: false },
  { label: 'Opus 5.5 (1.000 · $33.57)', x: 33.57, y: 99.98, color: '#2f2f2c', dx: -14, dy: -22, anchor: 'end' as const, bold: false },
  { label: 'Gemini 4 Carbon (0.999 · $83.39)', x: 83.39, y: 99.92, color: '#2f2f2c', dx: 0, dy: 34, anchor: 'end' as const, bold: false },
] as const

/**
 * Clean 4-beat Benchmarks & Deployment motion scene (`36s` = `4 x 9s`):
 *   Beat B1 (0–9s):   What We Measured + Kaggle Leaderboard
 *   Beat B2 (9–18s):  Unseen-Vendor Cost vs Accuracy Pareto Frontier
 *   Beat B3 (18–27s): Production SLA, VRAM & E2E Speed (1x GPU)
 *   Beat B4 (27–36s): Cross-Border EU Invoice Generalization (200 Unseen Invoices)
 */
export function BenchmarksScene() {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const t = frame / fps

  const beat: 1 | 2 | 3 | 4 = t < 9 ? 1 : t < 18 ? 2 : t < 27 ? 3 : 4
  const beatStart = beat === 1 ? 0 : beat === 2 ? 9 : beat === 3 ? 18 : 27
  const localT = t - beatStart
  const sceneOpacity = interpolate(t, [0, 0.4], [0, 1], clamp) * interpolate(t, [35.4, 36.0], [1, 0], clamp)

  const headline =
    beat === 1
      ? 'What we measured: 0.5513 → 1.00000.'
      : beat === 2
        ? 'Frontier accuracy at 9×–99× lower cost.'
        : beat === 3
          ? '1 GPU. 19.05 GB VRAM. 3,471 docs/hr.'
          : '+26.9 pp on German invoices — zero overlap.'

  const plotX = 110
  const plotY = 42
  const plotW = 1360
  const plotH = 420
  const logMin = Math.log10(0.5)
  const logMax = Math.log10(110)
  const pxX = (cost: number) => plotX + ((Math.log10(cost) - logMin) / (logMax - logMin)) * plotW
  const pxY = (acc: number) => plotY + ((101 - acc) / (101 - 55)) * plotH

  return (
    <AbsoluteFill
      style={{
        background: C.paper,
        opacity: sceneOpacity,
        padding: '56px 92px 46px',
        fontFamily: font.sans,
        color: C.ink,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      {/* Header */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontFamily: font.mono, fontSize: 18, fontWeight: 700, background: C.ink, color: '#fff', padding: '5px 14px' }}>
            RESULTS &amp; DEPLOYMENT · {beat} OF 4
          </span>
          <span style={{ fontFamily: font.mono, fontSize: 17, fontWeight: 700, color: C.muted }}>
            APERTUS-8B-ARTIFICIALY · 100% ON-PREM
          </span>
        </div>
        <h1
          style={{
            fontFamily: font.display,
            fontSize: 64,
            lineHeight: 1.08,
            fontWeight: 700,
            margin: '16px 0 0 0',
            letterSpacing: '-0.02em',
            opacity: fade(localT, 0, 0.35),
          }}
        >
          {headline}
        </h1>
      </div>

      {/* Main Content */}
      <div style={{ flex: 1, marginTop: 24, display: 'flex', alignItems: 'stretch' }}>
        {beat === 1 && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 22 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 22 }}>
              {[
                ['99.8%', 'fields extracted accurately', false],
                ['0', 'false pays on evaluation (n=400)', false],
                ['1.0000', 'Kaggle Public Leaderboard', true],
              ].map(([val, desc, yellow], i) => (
                <div
                  key={String(desc)}
                  style={{
                    ...BOX_LG,
                    background: yellow ? C.yellow : C.surface,
                    padding: '16px 26px',
                    opacity: fade(localT, i * 0.08, 0.35),
                  }}
                >
                  <div style={{ fontFamily: font.display, fontSize: 82, lineHeight: 1 }}>{val}</div>
                  <div style={{ fontSize: 21, fontWeight: 700, marginTop: 6 }}>{desc}</div>
                </div>
              ))}
            </div>

            <div style={{ ...BOX_LG, flex: 1, padding: '22px 28px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ fontFamily: font.display, fontSize: 30 }}>Kaggle Public Leaderboard &amp; Cost Comparison</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {KAGGLE_ROWS.map((r, i) => {
                  const w = interpolate(localT, [0.15 + i * 0.12, 0.85 + i * 0.12], [0, r.score * 100], clamp)
                  return (
                    <div key={r.label} style={{ display: 'grid', gridTemplateColumns: '420px 1fr 125px 125px', alignItems: 'center', gap: 16, fontSize: 20, fontWeight: 700 }}>
                      <span>{r.label}</span>
                      <div style={{ height: 20, background: '#fff', border: `3px solid ${C.ink}` }}>
                        <div style={{ height: '100%', width: `${w}%`, background: r.fill }} />
                      </div>
                      <span style={{ fontFamily: font.mono, textAlign: 'right', color: r.fill === C.pay ? C.pay : C.ink }}>{r.score.toFixed(5)}</span>
                      <span style={{ fontFamily: font.mono, textAlign: 'right', color: C.muted }}>{r.cost}</span>
                    </div>
                  )
                })}
              </div>
              <div style={{ fontFamily: font.mono, fontSize: 18, fontWeight: 700 }}>
                Matches GPT-6.1 Sol at ~9× lower cost · Beats Apertus-70B by +17.2 pp
              </div>
            </div>
          </div>
        )}

        {beat === 2 && (
          <div style={{ ...BOX_LG, flex: 1, padding: '24px 32px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontFamily: font.display, fontSize: 30 }}>Unseen Vendors (n=200) · Cost vs Accuracy Frontier</span>
              <span style={{ fontFamily: font.mono, fontSize: 17, fontWeight: 700, background: C.yellow, border: `3px solid ${C.ink}`, padding: '4px 12px' }}>
                Apertus-8B-Artificialy ($0.84/1k · 0.987)
              </span>
            </div>

            <svg width="100%" height="540" viewBox="0 0 1600 540" style={{ overflow: 'visible' }}>
              {[60, 70, 80, 90, 95, 100].map((yVal) => {
                const y = pxY(yVal)
                return (
                  <g key={yVal}>
                    <line x1={plotX} y1={y} x2={plotX + plotW} y2={y} stroke="rgba(29,29,27,0.18)" strokeWidth={1.5} />
                    <text x={plotX - 16} y={y + 6} textAnchor="end" fontFamily={font.mono} fontSize={18} fontWeight={700} fill={C.ink}>
                      {yVal}%
                    </text>
                  </g>
                )
              })}
              {[0.5, 1, 2, 5, 10, 25, 50, 100].map((xVal) => {
                const x = pxX(xVal)
                return (
                  <g key={xVal}>
                    <line x1={x} y1={plotY} x2={x} y2={plotY + plotH} stroke="rgba(29,29,27,0.15)" strokeDasharray="5 5" strokeWidth={1.5} />
                    <text x={x} y={plotY + plotH + 30} textAnchor="middle" fontFamily={font.mono} fontSize={18} fontWeight={700} fill={C.ink}>
                      ${xVal}
                    </text>
                  </g>
                )
              })}
              <rect x={plotX} y={plotY} width={plotW} height={plotH} fill="none" stroke={C.ink} strokeWidth={3.5} />

              <polyline
                fill="none"
                stroke={C.ink}
                strokeWidth={3}
                strokeDasharray="8 6"
                opacity={fade(localT, 0.3, 0.6)}
                points={[
                  [0.84, 98.73],
                  [0.9, 99.41],
                  [33.57, 99.98],
                ]
                  .map(([cx, cy]) => `${pxX(cx)},${pxY(cy)}`)
                  .join(' ')}
              />

              {PARETO_POINTS.map((p, idx) => {
                const s = spring({ frame: Math.max(0, Math.round((localT - 0.1 * idx) * fps)), fps, config: { damping: 16 } })
                const cx = pxX(p.x)
                const cy = pxY(p.y)
                return (
                  <g key={p.label} style={{ opacity: s }}>
                    {p.bold && <circle cx={cx} cy={cy} r={22} fill={C.yellow} stroke={C.ink} strokeWidth={3} />}
                    <circle cx={cx} cy={cy} r={p.bold ? 10 : 8} fill={p.color} stroke={C.ink} strokeWidth={2} />
                    {p.bold && <line x1={cx} y1={cy + 22} x2={cx} y2={cy + p.dy - 22} stroke={C.ink} strokeWidth={2.5} />}
                    <text
                      x={cx + p.dx}
                      y={cy + p.dy}
                      textAnchor={p.anchor}
                      fontFamily={p.bold ? font.sans : font.mono}
                      fontSize={p.bold ? 22 : 17}
                      fontWeight={700}
                      fill={C.ink}
                    >
                      {p.label}
                    </text>
                  </g>
                )
              })}

              <text x={plotX + plotW / 2} y={plotY + plotH + 62} textAnchor="middle" fontFamily={font.mono} fontSize={17} fontWeight={700} fill={C.muted}>
                Cost per 1,000 invoices (USD, log scale)
              </text>
            </svg>

            <div style={{ fontFamily: font.mono, fontSize: 18, fontWeight: 700, display: 'flex', justifyContent: 'space-between' }}>
              <span>Statistically ties Claude Opus 5.5 ($33.57/1k) &amp; Gemini 4 Carbon ($83.39/1k)</span>
              <span style={{ color: C.pay }}>40×–99× cheaper · 0 egress</span>
            </div>
          </div>
        )}

        {beat === 3 && (
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 24 }}>
            {[
              {
                tag: 'THROUGHPUT (1× GPU)',
                big: '3,471',
                unit: 'docs / hr (~1.0 s per invoice)',
                copy: '3.5× above the 1,000 docs/hr target — handles full enterprise invoice volume on a single GPU.',
                rows: [
                  ['Digital PDF E2E', '11.8 s'],
                  ['Phone Photo / Scan E2E', '18.2 s'],
                  ['Batch throughput', '3,471 / hr'],
                ],
                hi: true,
              },
              {
                tag: 'VRAM FOOTPRINT (1× GPU)',
                big: '19.05 GB',
                unit: 'single invoice peak VRAM',
                copy: 'Runs cleanly on 1 enterprise 24–48 GB GPU. VAT audit reuses the loaded 8B weights with zero extra VRAM.',
                rows: [
                  ['Base 8B weights', '18.46 GB'],
                  ['Artificialy LoRA adapter', '160 MB'],
                  ['High-throughput batch', '43.65 GB'],
                ],
                hi: false,
              },
              {
                tag: 'ECONOMICS & PRIVACY',
                big: '$0.84',
                unit: 'per 1,000 invoices (on-prem)',
                copy: 'No closed cloud APIs. Every PDF, IBAN, and vendor database record stays inside Elsinore infrastructure.',
                rows: [
                  ['vs GPT-6.1 Sol API', '~9× cheaper'],
                  ['vs Apertus-70B', '17× cheaper'],
                  ['External network egress', '0 bytes'],
                ],
                hi: false,
              },
            ].map((col, idx) => (
              <div
                key={col.tag}
                style={{
                  ...BOX_LG,
                  background: col.hi ? C.yellow : C.surface,
                  padding: 30,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  opacity: fade(localT, idx * 0.15, 0.4),
                }}
              >
                <div>
                  <div style={{ fontFamily: font.mono, fontSize: 16, fontWeight: 700 }}>{col.tag}</div>
                  <div style={{ fontFamily: font.display, fontSize: 78, lineHeight: 1, marginTop: 14 }}>{col.big}</div>
                  <div style={{ fontFamily: font.mono, fontSize: 17, fontWeight: 700, color: col.hi ? C.ink : C.pay, marginTop: 8 }}>{col.unit}</div>
                  <p style={{ fontSize: 21, lineHeight: 1.38, marginTop: 16, fontWeight: 500 }}>{col.copy}</p>
                </div>

                <div style={{ borderTop: `3px solid ${C.ink}`, paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {col.rows.map(([k, v]) => (
                    <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontFamily: font.mono, fontSize: 16, fontWeight: 700 }}>
                      <span style={{ color: C.muted }}>{k}</span>
                      <span>{v}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {beat === 4 && (
          <div style={{ ...BOX_LG, flex: 1, padding: '32px 38px', display: 'grid', gridTemplateColumns: '1.18fr 0.82fr', gap: 36 }}>
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontFamily: font.mono, fontSize: 17, fontWeight: 700, color: C.pay }}>
                  EXTERNAL BENCHMARK · 200 UNSEEN EUROPEAN INVOICES
                </div>
                <div style={{ fontFamily: font.display, fontSize: 36, marginTop: 8 }}>Swiss Fine-Tune Transfers Cleanly to Europe</div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
                {[
                  { group: 'Overall EU Suite (n = 200)', base: 90.5, v3: 99.5, tag: '199 / 200 exact (+9.0 pp)' },
                  { group: 'German Locale 1.234,56 (n = 67)', base: 71.64, v3: 98.51, tag: '+26.9 pp gain' },
                  { group: 'English & Swiss Invoices', base: 100.0, v3: 100.0, tag: '100% held' },
                ].map((item, idx) => {
                  const bW = interpolate(localT, [0.15 + idx * 0.16, 0.85 + idx * 0.16], [0, item.base], clamp)
                  const vW = interpolate(localT, [0.22 + idx * 0.16, 0.95 + idx * 0.16], [0, item.v3], clamp)
                  return (
                    <div key={item.group}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 20, fontWeight: 700, marginBottom: 8 }}>
                        <span>{item.group}</span>
                        <span style={{ fontFamily: font.mono, color: C.pay }}>{item.tag}</span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '190px 1fr 80px', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                        <span style={{ fontFamily: font.mono, fontSize: 16, fontWeight: 700, color: C.muted }}>Base 8B</span>
                        <div style={{ height: 16, background: '#fff', border: `3px solid ${C.ink}` }}>
                          <div style={{ height: '100%', width: `${bW}%`, background: '#8a877d' }} />
                        </div>
                        <span style={{ fontFamily: font.mono, fontSize: 16, fontWeight: 700, textAlign: 'right' }}>{item.base.toFixed(1)}%</span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '190px 1fr 80px', alignItems: 'center', gap: 12 }}>
                        <span style={{ fontFamily: font.mono, fontSize: 16, fontWeight: 700 }}>Apertus-8B-Artificialy</span>
                        <div style={{ height: 18, background: '#fff', border: `3px solid ${C.ink}` }}>
                          <div style={{ height: '100%', width: `${vW}%`, background: C.pay }} />
                        </div>
                        <span style={{ fontFamily: font.mono, fontSize: 17, fontWeight: 700, textAlign: 'right', color: C.pay }}>{item.v3.toFixed(1)}%</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div style={{ background: C.yellow, border: `4px solid ${C.ink}`, boxShadow: `8px 8px 0 ${C.ink}`, padding: 28, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontFamily: font.mono, fontSize: 16, fontWeight: 700 }}>WHY IT GENERALIZES</div>
                <div style={{ fontFamily: font.display, fontSize: 52, lineHeight: 1.05, marginTop: 10 }}>Zero overlap.</div>
                <p style={{ fontSize: 21, lineHeight: 1.4, marginTop: 14, fontWeight: 500 }}>
                  Trained exclusively on Swiss invoices, yet European decimal parsing &amp; normalization generalize straight to unseen German &amp; EU templates.
                </p>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {[
                  ['Corpus', 'InvoiceBenchmark MIT (n=200)'],
                  ['Training overlap', '0 documents'],
                  ['German lift', '+26.9 percentage points'],
                  ['On-prem cost', '$0.81 / 1k docs'],
                ].map(([k, v]) => (
                  <div key={k} style={{ background: '#fff', border: `3px solid ${C.ink}`, padding: '9px 12px', display: 'flex', justifyContent: 'space-between', fontFamily: font.mono, fontSize: 15, fontWeight: 700 }}>
                    <span style={{ color: C.muted }}>{k}</span>
                    <span>{v}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </AbsoluteFill>
  )
}
