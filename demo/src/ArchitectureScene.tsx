import type { CSSProperties } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { C, font } from './theme'

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const
const fade = (t: number, from: number, dur = 0.45) => interpolate(t, [from, from + dur], [0, 1], clamp)

const BOX: CSSProperties = {
  background: C.surface,
  border: `4px solid ${C.ink}`,
  boxShadow: `8px 8px 0 ${C.ink}`,
}

const BOX_LG: CSSProperties = {
  background: C.surface,
  border: `4px solid ${C.ink}`,
  boxShadow: `10px 10px 0 ${C.ink}`,
}

const STEPS = [
  { num: '01 · INGEST', title: 'PDF, Scan & Photo', sub: 'DE · FR · IT · EN bills', beat: 1, kind: 'plain' },
  { num: '02 · LOCAL CPU', title: 'OCR + Swiss QR', sub: '0.3s PDF · 6.6s scan', beat: 1, kind: 'plain' },
  { num: '03 · FINE-TUNE', title: 'Apertus-8B-Artificialy', sub: '19 GB VRAM · 0 egress', beat: 2, kind: 'model' },
  { num: '04 · CODE GATE', title: 'ElsinoreDB + Rules', sub: 'PAY / NOT PAY + reason', beat: 3, kind: 'gate' },
] as const

/**
 * Simple 3-beat Architecture motion scene (`30s` = `3 x 10s`), matching docs/pitch/index.html:
 *   Beat A1 (0–10s):  Local CPU prep (PP-OCRv6 + Swiss QR) cleans every format before GPU runs
 *   Beat A2 (10–20s): Apertus-8B-Artificialy reads all 11 fields verbatim, blind to ElsinoreDB
 *   Beat A3 (20–30s): ElsinoreDB + deterministic rules make the final PAY / NOT PAY call
 */
export function ArchitectureScene() {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const t = frame / fps

  const beat: 1 | 2 | 3 = t < 10 ? 1 : t < 20 ? 2 : 3
  const beatStart = beat === 1 ? 0 : beat === 2 ? 10 : 20
  const localT = t - beatStart
  const sceneOpacity = interpolate(t, [0, 0.4], [0, 1], clamp) * interpolate(t, [29.4, 30.0], [1, 0], clamp)

  const headline =
    beat === 1
      ? 'Clean every scan & Swiss QR on local CPU first.'
      : beat === 2
        ? 'Apertus-8B-Artificialy reads verbatim — blind to the DB.'
        : 'Deterministic rules decide PAY or NOT PAY.'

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
            HOW IT WORKS · STEP {beat} OF 3
          </span>
          <span
            style={{
              fontFamily: font.stamp,
              fontSize: 22,
              fontWeight: 700,
              color: C.pay,
              border: `4px double ${C.pay}`,
              borderRadius: 6,
              padding: '2px 14px',
              transform: 'rotate(-2deg)',
            }}
          >
            100% ON-PREM · 0 EGRESS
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

      {/* Persistent 4-step Pipeline */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 40px 1fr 40px 1.2fr 40px 1fr', alignItems: 'center', marginTop: 18 }}>
        {STEPS.map((st, idx) => {
          const active = st.beat === beat
          const isModel = st.kind === 'model'
          const isGate = st.kind === 'gate'
          const bg = isModel ? C.pay : isGate ? C.yellow : C.surface
          const fg = isModel ? '#fff' : C.ink
          return (
            <div key={st.num} style={{ display: 'contents' }}>
              <div
                style={{
                  ...BOX,
                  background: bg,
                  color: fg,
                  padding: '16px 18px',
                  opacity: active ? 1 : st.beat < beat ? 0.78 : 0.42,
                }}
              >
                <span style={{ fontFamily: font.mono, fontSize: 15, fontWeight: 700, border: `3px solid ${fg}`, padding: '2px 8px', display: 'inline-block' }}>
                  {st.num}
                </span>
                <div style={{ fontFamily: font.display, fontSize: 24, fontWeight: 700, marginTop: 10 }}>{st.title}</div>
                <div style={{ fontFamily: font.mono, fontSize: 15, fontWeight: 700, marginTop: 6, opacity: 0.9 }}>{st.sub}</div>
              </div>
              {idx < STEPS.length - 1 && (
                <div style={{ display: 'flex', justifyContent: 'center', fontFamily: font.mono, fontSize: 30, fontWeight: 700 }}>→</div>
              )}
            </div>
          )
        })}
      </div>

      {/* Simple Beat Detail */}
      <div style={{ flex: 1, marginTop: 24, display: 'flex', alignItems: 'stretch' }}>
        {beat === 1 && (
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 24, opacity: fade(localT, 0.1, 0.4) }}>
            <div style={{ ...BOX_LG, padding: 30, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontFamily: font.mono, fontSize: 16, fontWeight: 700, color: C.pay }}>STEP 1 · STRUCTURED INPUT</div>
                <div style={{ fontFamily: font.display, fontSize: 38, marginTop: 8 }}>Local OCR + Swiss QR Barcode</div>
                <p style={{ fontSize: 23, lineHeight: 1.4, marginTop: 12, fontWeight: 500 }}>
                  Before any LLM sees the invoice, local CPU handles tilted phone photos, preserves multi-column table alignment, and reads Swiss QR-bill barcodes directly.
                </p>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div style={{ background: C.paperSoft, border: `3px solid ${C.ink}`, padding: '14px 18px' }}>
                  <div style={{ fontFamily: font.display, fontSize: 24 }}>Layout OCR</div>
                  <div style={{ fontFamily: font.mono, fontSize: 17, marginTop: 4 }}>PP-OCRv6 + PyMuPDF</div>
                </div>
                <div style={{ background: C.paperSoft, border: `3px solid ${C.ink}`, padding: '14px 18px' }}>
                  <div style={{ fontFamily: font.display, fontSize: 24, color: C.pay }}>Swiss QR-Bill</div>
                  <div style={{ fontFamily: font.mono, fontSize: 17, marginTop: 4 }}>Exact IBAN, ref &amp; total</div>
                </div>
              </div>
            </div>

            <div style={{ ...BOX_LG, background: C.yellow, padding: 30, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ fontFamily: font.mono, fontSize: 16, fontWeight: 700 }}>LOCAL CPU PREP LATENCY</div>
              <div>
                <div style={{ fontFamily: font.display, fontSize: 78, lineHeight: 1 }}>0.26 s</div>
                <div style={{ fontFamily: font.mono, fontSize: 20, fontWeight: 700, marginTop: 8 }}>Digital PDF · 6.64 s Scan/Photo</div>
              </div>
              <div style={{ background: '#fff', border: `3px solid ${C.ink}`, padding: '12px 16px', fontFamily: font.mono, fontSize: 17, fontWeight: 700 }}>
                4 languages (DE · FR · IT · EN) · Zero external calls
              </div>
            </div>
          </div>
        )}

        {beat === 2 && (
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: 24, opacity: fade(localT, 0.1, 0.4) }}>
            <div style={{ ...BOX_LG, padding: 30, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontFamily: font.mono, fontSize: 17, fontWeight: 700, color: C.pay }}>ON-PREM GPU · SINGLE 24–48 GB CARD</span>
                <span style={{ fontFamily: font.mono, fontSize: 16, fontWeight: 700 }}>19.05 GB VRAM</span>
              </div>
              <div style={{ background: C.pay, color: '#fff', border: `4px solid ${C.ink}`, boxShadow: `6px 6px 0 ${C.ink}`, padding: 26 }}>
                <div style={{ fontFamily: font.display, fontSize: 38 }}>Apertus-8B-Artificialy</div>
                <p style={{ fontSize: 22, lineHeight: 1.4, marginTop: 10 }}>
                  Our fine-tuned Apertus-8B model reads all 11 invoice fields exactly as printed — and reuses its loaded base weights to verify VAT arithmetic with zero extra VRAM.
                </p>
              </div>
              <div style={{ background: C.paperSoft, border: `3px solid ${C.ink}`, padding: '12px 16px', fontFamily: font.mono, fontSize: 18, fontWeight: 700 }}>
                11.8 s PDF / 18.2 s scan end-to-end  ·  3,471 docs/hr batch
              </div>
            </div>

            <div style={{ ...BOX_LG, background: C.yellow, padding: 30, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', position: 'relative' }}>
              <div>
                <div style={{ fontFamily: font.mono, fontSize: 16, fontWeight: 700, color: C.refuse }}>INTENTIONAL ISOLATION</div>
                <div style={{ fontFamily: font.display, fontSize: 36, marginTop: 8 }}>Never Peek at the DB</div>
                <p style={{ fontSize: 22, lineHeight: 1.4, marginTop: 12, fontWeight: 500 }}>
                  If the model sees stored vendor IBANs while reading, it quietly &quot;autocorrects&quot; fraud — erasing the clue!
                </p>
              </div>
              <div
                style={{
                  alignSelf: 'flex-start',
                  fontFamily: font.stamp,
                  fontSize: 28,
                  fontWeight: 700,
                  color: C.refuse,
                  border: `5px double ${C.refuse}`,
                  borderRadius: 6,
                  padding: '4px 14px',
                  background: '#fff',
                  transform: `rotate(-5deg) scale(${spring({ frame: Math.max(0, Math.round((localT - 0.5) * fps)), fps, config: { damping: 14 } })})`,
                }}
              >
                BLIND EXTRACT
              </div>
              <div style={{ background: '#fff', border: `3px solid ${C.ink}`, padding: 14, fontFamily: font.mono, fontSize: 16, fontWeight: 700 }}>
                ElsinoreDB stays behind the gate:<br />140 vendors · 20 blacklist · 632 paid
              </div>
            </div>
          </div>
        )}

        {beat === 3 && (
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1.1fr', gap: 24, opacity: fade(localT, 0.1, 0.4) }}>
            <div style={{ ...BOX_LG, padding: 28, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ fontFamily: font.display, fontSize: 34 }}>Four Deterministic Checks</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                {[
                  ['1. Blacklist', 'UID & IBAN match'],
                  ['2. IBAN on File', 'Mod-97 + vendor match'],
                  ['3. Duplicates', '632 paid invoices'],
                  ['4. VAT & Math', 'Subtotal + VAT = Total'],
                ].map(([h, d]) => (
                  <div key={h} style={{ border: `3px solid ${C.ink}`, background: '#fff', padding: 16 }}>
                    <div style={{ fontFamily: font.display, fontSize: 24 }}>{h}</div>
                    <div style={{ fontSize: 18, color: C.muted, marginTop: 4, fontWeight: 500 }}>{d}</div>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 18 }}>
                <div style={{ flex: 1, textAlign: 'center', fontFamily: font.stamp, fontSize: 34, fontWeight: 700, color: C.pay, border: `5px double ${C.pay}`, padding: '8px 0', background: '#fff' }}>
                  PAY
                </div>
                <div style={{ flex: 1, textAlign: 'center', fontFamily: font.stamp, fontSize: 34, fontWeight: 700, color: C.refuse, border: `5px double ${C.refuse}`, padding: '8px 0', background: '#fff' }}>
                  NOT PAY
                </div>
              </div>
            </div>

            <div style={{ ...BOX_LG, padding: 28, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontFamily: font.display, fontSize: 32 }}>Accuracy on 200 Unseen Vendors</span>
                <span style={{ fontFamily: font.mono, fontSize: 18, fontWeight: 700, color: C.pay }}>+36.3 pp</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {[
                  { label: 'Apertus-8B Base (Zero-shot)', val: 0.6245, color: '#8a877d', tag: 'Baseline' },
                  { label: 'Apertus-8B-Artificialy (AI only)', val: 0.9354, color: C.ink, tag: '+31.1 pp fine-tune' },
                  { label: '+ ElsinoreDB & Policy Rules', val: 0.9873, color: C.pay, tag: '+5.2 pp rules' },
                ].map((r, i) => {
                  const w = interpolate(localT, [0.15 + i * 0.2, 0.9 + i * 0.2], [0, r.val * 100], clamp)
                  return (
                    <div key={r.label}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 20, fontWeight: 700, marginBottom: 6 }}>
                        <span>{r.label}</span>
                        <span style={{ fontFamily: font.mono }}>{r.val.toFixed(3)} ({r.tag})</span>
                      </div>
                      <div style={{ height: 24, background: '#fff', border: `3px solid ${C.ink}` }}>
                        <div style={{ height: '100%', width: `${w}%`, background: r.color }} />
                      </div>
                    </div>
                  )
                })}
              </div>
              <div style={{ background: C.yellow, border: `3px solid ${C.ink}`, padding: '12px 16px', fontFamily: font.mono, fontSize: 17, fontWeight: 700 }}>
                AI extracts cleanly; deterministic code decides every payout with a reason.
              </div>
            </div>
          </div>
        )}
      </div>
    </AbsoluteFill>
  )
}
