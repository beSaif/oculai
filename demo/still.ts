/**
 * One frame of the video in ~3 s, to check a moment before rendering it all.
 *
 *   pnpm still 66.5        the frame at 66.5 s (seconds on the output timeline)
 *   pnpm still card        the end card, fully faded in
 *   pnpm still <clip>      1.5 s into that clip (names from capture/cuts.json)
 *
 * Writes out/still.png.
 */
import { spawnSync } from 'node:child_process'
import { CARD_AT, CUTS, TOTAL } from './src/data'
import { FPS } from './src/theme'

const what = process.argv[2] ?? 'card'
const clip = CUTS.find((c) => c.name === what)
const at = what === 'card' ? Math.min(CARD_AT + 1.5, TOTAL - 0.1) : clip ? clip.from + 1.5 : Number(what)
if (!Number.isFinite(at)) {
  console.error(`pnpm still <seconds | card | clip name>; clips: ${CUTS.map((c) => c.name).join(', ')}`)
  process.exit(1)
}
const frame = Math.max(0, Math.min(Math.round(TOTAL * FPS) - 1, Math.round(at * FPS)))
console.log(`frame ${frame} (${at.toFixed(2)} s) → out/still.png`)
const r = spawnSync('pnpm', ['exec', 'remotion', 'still', 'Walkthrough', 'out/still.png', `--frame=${frame}`, '--log=error'], { stdio: 'inherit' })
process.exit(r.status ?? 1)
