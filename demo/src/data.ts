/**
 * Everything that is specific to this video. Times are seconds on the output timeline.
 * Clips come from capture/cuts.json (written when filming); in silent mode no ElevenLabs audio is mounted.
 */
import cutsJson from '../capture/cuts.json'
import manifestJson from '../voice/manifest.json'
import linesJson from '../voice/lines.json'
import type { Key } from './Camera'
import { C } from './theme'

export const VIDEO = 'rec/screen.mp4'

// --- end card ---------------------------------------------------------------------------------
export const TITLE = 'To pay, or not to pay.'
export const TAGLINE = 'An accounts-payable clerk for Elsinore Research AG — built on Apertus.'
export const CREDIT = 'Hack Apertus Basel · Artificialy challenge · Apertus-8B-Artificialy'
/** The product's own logo in public/ (e.g. 'brand/logo.png'), shown in place of TITLE; '' for the text title. */
export const LOGO = ''
/** End card background matches docs/pitch/index.html yellow cover & closing slides. */
export const CARD_BG = C.yellow

/** Tag colour per role passed to roll(); leave `who` empty there to show no tags. */
export const ROLE_COLORS: Record<string, string> = { Admin: C.accent, User: C.navy }

// --- clips ------------------------------------------------------------------------------------
export type Cut = { name: string; who: string; from: number; until: number }
export const CUTS = cutsJson as unknown as Cut[]
export const VIDEO_END = CUTS.at(-1)?.until ?? 0

/**
 * Where the footage sits in the frame. Subtitles are never burned in, so the box fills the frame;
 * only a video with roles keeps a slim strip below the box for the role tags.
 */
export const TAGGED = CUTS.some((c) => c.who)
export const SCREEN = TAGGED ? { x: 128, y: 20, w: 1664, h: 936 } : { x: 64, y: 36, w: 1792, h: 1008 }

const clip = (name: string) => CUTS.find((c) => c.name === name)

/** `s` seconds after clip `name` starts. */
export function after(name: string, s = 0.3): number {
  const c = clip(name)
  if (!c) throw new Error(`no clip "${name}" in capture/cuts.json`)
  return c.from + s
}

// --- narration (optional; silent mode skips Audio rendering) ----------------------------------
type LineSpec = { id: string; clip: string; offset?: number; after?: string; gap?: number; text: string }
export type Line = { id: string; at: number; seconds: number; text: string }

const voice = manifestJson as unknown as Record<string, { seconds: number }>
export const SILENT = true

const placed: Record<string, Line> = {}
export const NARRATION: Line[] = SILENT
  ? []
  : (linesJson as LineSpec[]).flatMap((l) => {
      if (!clip(l.clip) || !voice[l.id]) return []
      const prev = l.after ? placed[l.after] : undefined
      if (l.after && !prev) return []
      const at = prev ? prev.at + prev.seconds + (l.gap ?? 0.5) : after(l.clip, l.offset ?? 0.3)
      return [(placed[l.id] = { id: l.id, at, seconds: voice[l.id].seconds, text: l.text })]
    })

// --- section timeline -------------------------------------------------------------------------
export const SCREEN_HOLD = NARRATION.length
  ? Math.max(VIDEO_END, NARRATION.reduce((a, l) => Math.max(a, l.at + l.seconds), VIDEO_END)) + 0.5
  : VIDEO_END + 0.5

export const ARCH_AT = SCREEN_HOLD
export const ARCH_LEN = 30 // 3 × 10s beats
export const BENCH_AT = ARCH_AT + ARCH_LEN
export const BENCH_LEN = 36 // 4 × 9s beats
export const CARD_AT = BENCH_AT + BENCH_LEN
export const TOTAL = CARD_AT + 3.5

// --- camera -----------------------------------------------------------------------------------
const WIDE = { x: 960, y: 540, s: 1 }
const k = (t: number, v: { x: number; y: number; s: number }): Key => ({ t, ...v })

export function zoom(from: number, point: { x: number; y: number; s: number }, until: number, ease = 0.9): Key[] {
  return [k(from, WIDE), k(from, point), k(until, point), k(until + ease, WIDE)]
}

export const CAMERA: Key[] = [
  k(0, WIDE),
  ...(clip('checks') && clip('ask') ? zoom(after('checks', 0), { x: 1152, y: 520, s: 1.25 }, after('ask', 0), 0) : []),
]
