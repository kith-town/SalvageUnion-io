/**
 * `bun --filter web brand:screenshots` — the install dialog's screenshots
 * (`screenshots` in `public/site.webmanifest`), taken from the running site.
 *
 * Chrome and Edge draw their fuller install dialog only for a manifest with a
 * `wide` screenshot (desktop) and a `narrow` one (a phone); without them the
 * dialog is a bare name and icon. Each is the first screen of a real page at
 * its real size, never a mock-up, and of a page that draws no artwork: the
 * Workshop Manual's art never lives in git (AGENTS.md), and these files do,
 * beside the icons `bun run brand` writes.
 *
 * It reads this checkout's dev server (`bun run dev`, on `portFor()`), signed
 * out, and fails when none answers. Rerun it when the Reference contents or
 * the Training Bay's front door changes its look; `__tests__/pwa.test.ts`
 * holds every file to the size the manifest declares.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { launchBrowser } from 'gates/lib/chromium'
import { portFor } from 'gates/ports'
import sharp from 'sharp'

const PUBLIC = join(import.meta.dir, '../../public')

/** The two shapes: CSS pixels, and the device pixel ratio the file is taken at. */
const FORM_FACTORS = {
  wide: { width: 1280, height: 720, scale: 2 },
  narrow: { width: 390, height: 844, scale: 2 }
} as const

/** The pages shown, the Reference first: [file stem, path]. */
const PAGES = [
  ['reference', '/reference/'],
  ['training-bay', '/build/']
] as const

function log(message: string) {
  // biome-ignore lint/suspicious/noConsole: CLI script — progress on stdout is the point
  console.log(message)
}

const base = `http://localhost:${portFor()}`
const up = await fetch(base, { signal: AbortSignal.timeout(5000) }).then(
  response => response.ok,
  () => false
)
if (!up) throw new Error(`no dev server on ${base}: start one with \`bun run dev\``)

const browser = await launchBrowser()
try {
  for (const [stem, path] of PAGES) {
    for (const [form, { width, height, scale }] of Object.entries(FORM_FACTORS)) {
      const context = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor: scale,
        reducedMotion: 'reduce'
      })
      const page = await context.newPage()
      await page.goto(base + path, { waitUntil: 'load' })
      // The app keeps a connection open in dev, so idle is waited for, not required.
      await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined)
      await page.locator('main, #root > *').first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      // A phone and an installed window draw no scrollbar; a desktop tab's would crop the page.
      await page.addStyleTag({ content: 'html { scrollbar-width: none; }' })
      const file = join(PUBLIC, 'screenshots', `${stem}-${form}.png`)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(
        file,
        await sharp(await page.screenshot())
          .png({ palette: true, compressionLevel: 9 })
          .toBuffer()
      )
      log(`wrote ${file} (${width * scale}x${height * scale})`)
      await context.close()
    }
  }
} finally {
  await browser.close()
}
