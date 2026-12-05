/**
 * Starts Oscar for filming. The app keeps all its state in the browser (localStorage), so there is no
 * database to clone: a fresh browser context per run is the clean state.
 *
 * To leave the developer's own `web/.next` (and any dev server on :3000) alone, web/ is APFS-cloned once
 * into demo/.cache/pristine/web and production-built there. `data/` is symlinked next to it so the
 * `/api/docs` routes (which read `../data`) find the PDFs. Delete demo/.cache/pristine to rebuild after
 * a UI change.
 *
 *   pnpm app    start it by hand to look around
 */
import 'dotenv/config'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'

const DEMO = new URL('..', import.meta.url).pathname
const REPO = join(DEMO, '..')
const PRISTINE = join(DEMO, '.cache', 'pristine')
const APP = join(PRISTINE, 'web')

export const PORT = Number(new URL(process.env.DEMO_BASE ?? 'http://127.0.0.1:3000').port || 3000)
const READY = `http://127.0.0.1:${PORT}/inbox`

function pristine() {
  if (existsSync(join(APP, '.next', 'BUILD_ID'))) return
  console.log('building Oscar for filming (once)…')
  rmSync(PRISTINE, { recursive: true, force: true })
  mkdirSync(PRISTINE, { recursive: true })
  execFileSync('rsync', ['-a', '--exclude', '.next', '--exclude', 'node_modules', join(REPO, 'web') + '/', APP + '/'])
  execFileSync('cp', ['-c', '-R', join(REPO, 'web', 'node_modules'), join(APP, 'node_modules')])
  symlinkSync(join(REPO, 'data'), join(PRISTINE, 'data'))
  symlinkSync(join(REPO, 'cache'), join(PRISTINE, 'cache')) // page images for /api/docs/[id]/page
  const nextBin = join(APP, 'node_modules', '.bin', 'next')
  execFileSync(nextBin, ['build'], { cwd: APP, stdio: 'inherit', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } })
}

async function up(url: string, ms: number) {
  const until = Date.now() + ms
  while (Date.now() < until) {
    try {
      if ((await fetch(url)).ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error(`the app did not come up at ${url}`)
}

export async function startApp(): Promise<() => void> {
  pristine()
  try {
    execFileSync('lsof', ['-t', '-i', `:${PORT}`, '-sTCP:LISTEN'])
    throw new Error(`port ${PORT} is busy; set DEMO_BASE in demo/.env to a free port`)
  } catch (e) {
    if ((e as Error).message.startsWith('port')) throw e
  }
  // no LLM_* env: the assistant uses its scripted replies, so the ⌘K answer is the same every take
  const env = { ...process.env, LLM_BASE_URL: '', LLM_NAME: '', LLM_API_KEY: '', NEXT_TELEMETRY_DISABLED: '1' }
  const nextBin = join(APP, 'node_modules', '.bin', 'next')
  const server = spawn(nextBin, ['start', '--port', String(PORT)], { cwd: APP, env, stdio: ['ignore', 'ignore', 'inherit'] })
  const stop = () => {
    if (server.exitCode === null) server.kill('SIGTERM')
  }
  process.on('exit', stop)
  await up(READY, 60_000)
  return stop
}

if (process.argv[1]?.endsWith('app.ts')) {
  startApp().then(() => console.log(`app on http://127.0.0.1:${PORT}/, Ctrl-C to stop`))
}
