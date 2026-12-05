/**
 * The story, filmed: one accounts-payable clerk's screen, so no role tags.
 *   inbox → open (search, phone photo) → read (straightened, standardized) → fields (IBAN, where it was read)
 *   → checks (IBAN not on file) → ask (Oscar explains) → block → payplan → audit
 *
 * The demo invoice is doc-3c7920f2fa82, Baselbiet Food Service AG · 0031/2026: a phone photo whose only failing
 * check is a changed IBAN. App state lives in the browser, so a fresh context is a clean start every run.
 *
 * `pnpm make` films only the clips that changed. By hand: `pnpm record`, or `ONLY=checks,ask pnpm record`.
 */
import 'dotenv/config'
import { existsSync, readFileSync } from 'node:fs'
import { chromium, type Page } from 'playwright'
import { startApp } from './app'
import { DPR, SIZE, StopEarly, click, cut, drain, fillTo, finish, hold, moveTo, point, prepare, roll, type } from './film'

const BASE = process.env.DEMO_BASE ?? 'http://127.0.0.1:3000'
const DOC = 'doc-3c7920f2fa82'

type Line = { id: string; clip: string; offset?: number; after?: string; text: string }
const LINES: Line[] = JSON.parse(readFileSync(new URL('../voice/lines.json', import.meta.url), 'utf8'))
const VOICE: Record<string, { seconds: number }> = JSON.parse(readFileSync(new URL('../voice/manifest.json', import.meta.url), 'utf8'))
const TAIL = 0.35
const SILENT = !process.env.ELEVENLABS_API_KEY || process.env.DEMO_SILENT === '1'
function need(clip: string) {
  return LINES.filter((l) => l.clip === clip && !l.after).reduce((a, l) => {
    const s = !SILENT && VOICE[l.id]?.seconds ? VOICE[l.id].seconds : Math.min(7.5, l.text.split(/\s+/).length / 3.0)
    return Math.max(a, (l.offset ?? 0.3) + s + TAIL)
  }, 0)
}
const fill = (clip: string, reserve = 0) => fillTo(need(clip), reserve)

async function settle(page: Page) {
  await page.waitForLoadState('networkidle')
  await page.evaluate('document.fonts.ready')
}
/** Every page image in the document view has loaded. */
async function imagesLoaded(page: Page) {
  await page.waitForFunction(
    `[...document.querySelectorAll('main section[aria-label=Document] img')].every((i) => i.complete && i.naturalWidth > 0)`,
    undefined,
    { timeout: 15_000 },
  )
}

async function main() {
  const stopApp = await startApp()
  const browser = existsSync(chromium.executablePath())
    ? await chromium.launch()
    : await chromium.launch({ channel: 'chrome' })
  try {
    const ctx = await browser.newContext({ viewport: SIZE, deviceScaleFactor: DPR })
    await prepare(ctx)
    const page = await ctx.newPage()
    page.on('dialog', (d) => d.accept())
    const main = page.locator('main')

    // warm the invoice's page images off camera, then park on the inbox
    await page.goto(`${BASE}/invoices/${DOC}`)
    await settle(page)
    await imagesLoaded(page)
    await page.getByRole('button', { name: 'Photo', exact: true }).click()
    await imagesLoaded(page)
    await page.getByRole('button', { name: 'Straightened', exact: true }).click()
    await page.goto(`${BASE}/inbox`)
    await settle(page)
    await moveTo(page, 760, 420)

    // 1. inbox -----------------------------------------------------------------------------------
    await roll(page, 'inbox', '')
    await hold(1200)
    await point(page, main.locator('tbody tr').nth(1).locator('td').nth(3))
    await hold(900)
    await point(page, main.locator('tbody tr').nth(3).locator('td').nth(3))
    await hold(700)
    await point(page, main.locator('tbody tr').nth(3).locator('td').nth(4))
    await fill('inbox', 1.4)
    await click(page, main.locator("[aria-label='Saved views'] button").nth(2))
    await fill('inbox')
    await cut()

    // 2. open ------------------------------------------------------------------------------------
    await roll(page, 'open', '')
    await hold(400)
    await type(page, main.locator('section[aria-label=Invoices] input'), 'Baselbiet', { cps: 16, lead: 9 })
    await hold(700)
    await click(page, main.locator(`a[href='/invoices/${DOC}']`))
    await page.waitForURL(`**/invoices/${DOC}`)
    await imagesLoaded(page)
    await hold(1500)
    await click(page, page.getByRole('button', { name: 'Photo', exact: true }))
    await imagesLoaded(page)
    await moveTo(page, 600, 520)
    await fill('open')
    await cut()

    // 3. read ------------------------------------------------------------------------------------
    await roll(page, 'read', '')
    await click(page, page.getByRole('button', { name: 'Straightened', exact: true }))
    await imagesLoaded(page)
    await hold(900)
    await point(page, main.locator('section[aria-label=Document] [data-box="name"]').first())
    await fill('read', 2.2)
    await click(page, page.getByRole('button', { name: 'Standardized', exact: true }))
    await moveTo(page, 600, 480)
    await fill('read')
    await cut()

    // 4. fields ----------------------------------------------------------------------------------
    await roll(page, 'fields', '')
    await hold(500)
    await click(page, main.locator("[role=tabpanel] [data-field='iban'] button").first())
    await hold(3200)
    await point(page, main.locator("[data-sheet='reference']"))
    await fill('fields')
    await cut()

    // 5. checks ----------------------------------------------------------------------------------
    await roll(page, 'checks', '')
    await click(page, page.getByRole('tab', { name: /^Checks/ }))
    await hold(1500)
    await point(page, main.locator('section[aria-labelledby=dchk-h] li').filter({ hasText: 'Vendor in company database' }))
    await hold(1300)
    await point(page, main.locator('section[aria-labelledby=dchk-h] li').filter({ hasText: 'Not on the blacklist' }))
    await hold(1100)
    await point(page, main.locator('section[aria-labelledby=dchk-h] li').filter({ hasText: 'Not paid before' }))
    await hold(1100)
    await point(page, main.locator('section[aria-labelledby=dchk-h] li').filter({ hasText: 'Total follows' }))
    await fill('checks', 3.6)
    await point(page, main.locator('section[aria-labelledby=dchk-h] li').filter({ hasText: 'IBAN is valid' }))
    await fill('checks')
    await cut()

    // 6. ask -------------------------------------------------------------------------------------
    await roll(page, 'ask', '')
    await hold(300)
    await click(page, page.getByRole('button', { name: 'Ask Oscar' }))
    await hold(500)
    await type(page, page.getByPlaceholder('Ask about this page or an invoice'), "Why shouldn't we pay this one?", { cps: 60, lead: 10 })
    await page.keyboard.press('Enter')
    await page.getByText('known channel').waitFor({ timeout: 20_000 })
    await moveTo(page, 1180, 420)
    await fill('ask')
    await cut()

    // 7. block -----------------------------------------------------------------------------------
    await roll(page, 'block', '')
    await click(page, page.getByRole('button', { name: 'Close Oscar' }))
    await hold(500)
    await click(page, main.locator('section[aria-labelledby=ddec-h] button').filter({ hasText: /^Block/ }))
    await page.getByRole('status').filter({ hasText: 'Blocked' }).waitFor()
    await fill('block')
    await cut()

    // 8. payplan ---------------------------------------------------------------------------------
    await roll(page, 'payplan', '')
    await click(page, page.getByRole('link', { name: 'Pay plan' }))
    await settle(page)
    await hold(900)
    await point(page, main.getByText('Week of 7–11 Dec'))
    await hold(1200)
    await point(page, main.getByText('Week of 28–31 Dec'))
    await fill('payplan', 1.8)
    await point(page, main.getByText('Priority queue'))
    await fill('payplan')
    await cut()

    // 9. audit (its last frame holds under the closing line) ----------------------------------------
    await roll(page, 'audit', '')
    await click(page, page.getByRole('link', { name: 'Audit log' }))
    await settle(page)
    await hold(900)
    await point(page, main.locator('section[aria-label=Entries] li').first())
    await fill('audit')
    await cut()

    await finish()
  } catch (e) {
    if (e instanceof StopEarly) await finish()
    else {
      await drain()
      throw e
    }
  } finally {
    await browser.close()
    stopApp()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
