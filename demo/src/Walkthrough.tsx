import type { ReactNode } from 'react'
import { AbsoluteFill, Audio, Freeze, Img, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion'
import { ArchitectureScene } from './ArchitectureScene'
import { BenchmarksScene } from './BenchmarksScene'
import { Camera, type Key } from './Camera'
import { C, font } from './theme'
import { ARCH_AT, ARCH_LEN, BENCH_AT, BENCH_LEN, CAMERA, CARD_AT, CARD_BG, CREDIT, CUTS, LOGO, NARRATION, ROLE_COLORS, SCREEN, SCREEN_HOLD, SILENT, TAGLINE, TITLE, VIDEO, VIDEO_END } from './data'

function useT() {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  return frame / fps
}

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const

function fadeSlide(t: number, from: number, until: number) {
  const a = interpolate(t, [from, from + 0.45], [0, 1], clamp)
  const b = interpolate(t, [until - 0.35, until], [1, 0], clamp)
  const dy = interpolate(t, [from, from + 0.45], [14, 0], clamp)
  return { opacity: a * b, transform: `translateY(${dy}px)` }
}

/** Whose screen this is, bottom-left under the screen box. */
function Tag({ children, from, until, color }: { children: ReactNode; from: number; until: number; color: string }) {
  const t = useT()
  if (t < from || t > until) return null
  return (
    <div
      style={{
        position: 'absolute',
        left: SCREEN.x,
        top: SCREEN.y + SCREEN.h + 20,
        background: color,
        color: '#fff',
        fontFamily: font.mono,
        fontSize: 20,
        letterSpacing: 1.6,
        textTransform: 'uppercase',
        padding: '8px 16px',
        borderRadius: 8,
        boxShadow: '0 8px 24px rgba(27,27,31,0.22)',
        ...fadeSlide(t, from, until),
      }}
    >
      {children}
    </div>
  )
}

/** Consecutive clips of the same role share one tag; the last one runs through the held frame. */
const TAGS = CUTS.filter((c) => c.who).reduce<{ who: string; from: number; until: number }[]>((acc, c) => {
  const prev = acc.at(-1)
  if (prev && prev.who === c.who && Math.abs(prev.until - c.from) < 0.05) prev.until = c.until
  else acc.push({ who: c.who, from: c.from, until: c.until })
  return acc
}, [])
if (TAGS.length) TAGS[TAGS.length - 1].until = CARD_AT

function EndCard() {
  const t = useT()
  const { fps } = useVideoConfig()
  const frame = useCurrentFrame()
  const a = interpolate(t, [0, 0.45], [0, 1], clamp)
  const b = interpolate(t, [0.15, 0.7], [0, 1], clamp)
  const stampScale = spring({ frame: Math.max(0, frame - Math.round(0.45 * fps)), fps, config: { damping: 13 } })
  return (
    <AbsoluteFill style={{ background: CARD_BG, opacity: a, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center', opacity: b, maxWidth: 1520, padding: '0 48px' }}>
        <div
          style={{
            display: 'inline-block',
            fontFamily: font.stamp,
            fontSize: 42,
            fontWeight: 700,
            color: C.pay,
            border: `7px double ${C.pay}`,
            borderRadius: 10,
            padding: '8px 34px 4px',
            background: '#fff',
            boxShadow: `8px 8px 0 ${C.ink}`,
            transform: `rotate(-4deg) scale(${stampScale})`,
            marginBottom: 34,
          }}
        >
          PAY · 1.00000
        </div>
        {LOGO ? (
          <Img src={staticFile(LOGO)} alt={TITLE} style={{ display: 'block', maxWidth: 720, maxHeight: 540, margin: '0 auto' }} />
        ) : (
          <div style={{ fontFamily: font.display, fontSize: 104, color: C.ink, lineHeight: 1.02, fontWeight: 700 }}>{TITLE}</div>
        )}
        <div style={{ fontFamily: font.sans, fontSize: 38, color: C.body, marginTop: 22, fontWeight: 600 }}>{TAGLINE}</div>
        <div style={{ fontFamily: font.mono, fontSize: 21, color: C.muted, marginTop: 38, letterSpacing: 1.1, fontWeight: 700 }}>{CREDIT}</div>
      </div>
    </AbsoluteFill>
  )
}

/** The footage, frozen on its last frame once it runs out. */
function Footage() {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const last = Math.max(0, Math.floor(VIDEO_END * fps) - 2)
  const video = <OffthreadVideo src={staticFile(VIDEO)} muted style={{ width: 1920, height: 1080 }} />
  return frame >= last ? <Freeze frame={last}>{video}</Freeze> : video
}

/** Camera zoom is relative to the screen box; the layer itself is 1920 px wide. */
const screenKeys = (keys: Key[]) => keys.map((k) => ({ ...k, s: k.s * (SCREEN.w / 1920) }))
const screenStyle = { left: SCREEN.x, top: SCREEN.y, borderRadius: 10, boxShadow: '0 0 0 1px rgba(27,27,31,0.10), 0 10px 30px rgba(27,27,31,0.10)' }

export function Walkthrough() {
  const { fps } = useVideoConfig()
  const f = (s: number) => Math.round(s * fps)
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      {VIDEO_END > 0 && (
        <Sequence durationInFrames={Math.max(1, f(SCREEN_HOLD + 0.3))} name="screen">
          <Camera keys={screenKeys(CAMERA)} width={SCREEN.w} height={SCREEN.h} style={screenStyle}>
            <Footage />
          </Camera>
        </Sequence>
      )}
      {TAGS.map((tag) => (
        <Tag key={tag.from} from={tag.from} until={tag.until} color={ROLE_COLORS[tag.who] ?? C.navy}>
          {tag.who} view
        </Tag>
      ))}
      <Sequence from={f(ARCH_AT)} durationInFrames={f(ARCH_LEN + 0.3)} name="architecture">
        <ArchitectureScene />
      </Sequence>
      <Sequence from={f(BENCH_AT)} durationInFrames={f(BENCH_LEN + 0.3)} name="benchmarks">
        <BenchmarksScene />
      </Sequence>
      <Sequence from={f(CARD_AT)} name="end card">
        <EndCard />
      </Sequence>
      {!SILENT &&
        NARRATION.map((l) => (
          <Sequence key={l.id} from={f(l.at)} name={l.id}>
            <Audio src={staticFile(`rec/voice/${l.id}.mp3`)} />
          </Sequence>
        ))}
    </AbsoluteFill>
  )
}
