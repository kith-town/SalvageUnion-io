import { describe, expect, spyOn, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  CHECKOUT_BROWSERS,
  chromeExecutable,
  FORCE_ONLINE,
  headlessShell,
  launchBrowser
} from '../lib/chromium'

/**
 * `packages/gates/lib/chromium.ts` — the one Chromium launcher the shot,
 * dev-backend and the reference site brand/og:image scripts share.
 */

/** Runs `run` with `SHOT_CHROME_PATH` set to `value` (or unset), restoring it after. */
async function withEnv<T>(value: string | undefined, run: () => Promise<T> | T): Promise<T> {
  const saved = process.env.SHOT_CHROME_PATH
  if (value === undefined) delete process.env.SHOT_CHROME_PATH
  else process.env.SHOT_CHROME_PATH = value
  try {
    return await run()
  } finally {
    if (saved === undefined) delete process.env.SHOT_CHROME_PATH
    else process.env.SHOT_CHROME_PATH = saved
  }
}

describe('chromeExecutable', () => {
  test("uses Playwright's own Chromium when it is installed", async () => {
    expect(await withEnv(undefined, () => chromeExecutable(process.execPath))).toBeUndefined()
  })

  test("without Playwright's own, the checkout's newest headless shell", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pw-browsers-'))
    try {
      expect(headlessShell(dir)).toBeUndefined()
      for (const rev of ['1200', '1234']) {
        const bin = join(dir, `chromium_headless_shell-${rev}`, 'chrome-headless-shell-linux64')
        mkdirSync(bin, { recursive: true })
        writeFileSync(join(bin, 'chrome-headless-shell'), '')
      }
      mkdirSync(join(dir, 'chromium_headless_shell-1300', 'empty'), { recursive: true })
      mkdirSync(join(dir, 'ffmpeg-1'))
      const newest = join(
        dir,
        'chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell'
      )
      expect(await withEnv(undefined, () => chromeExecutable('/no/own', dir))).toBe(newest)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    expect(headlessShell('/no/such/dir')).toBeUndefined()
    expect(CHECKOUT_BROWSERS.endsWith('.pw-browsers')).toBe(true)
  })

  test('FORCE_ONLINE makes navigator.onLine true', () => {
    class Nav {
      get onLine() {
        return false
      }
    }
    const g = globalThis as { Navigator?: unknown }
    const saved = g.Navigator
    g.Navigator = Nav
    try {
      new Function(FORCE_ONLINE)()
      expect(new Nav().onLine).toBe(true)
    } finally {
      g.Navigator = saved
    }
  })

  test('SHOT_CHROME_PATH overrides every other choice', async () => {
    expect(await withEnv('/custom/chrome', () => chromeExecutable(process.execPath))).toBe(
      '/custom/chrome'
    )
  })
})

describe('launchBrowser', () => {
  /** Launches with Playwright's `launch` stubbed, returning the options it was given. */
  async function launchOptions(own: string, envPath: string | undefined, options?: object) {
    const { chromium } = await import('@playwright/test')
    const executable = spyOn(chromium, 'executablePath').mockReturnValue(own)
    const launch = spyOn(chromium, 'launch').mockImplementation(
      (async (given: unknown) => given) as unknown as typeof chromium.launch
    )
    try {
      return await withEnv(envPath, async () => (await launchBrowser(options)) as unknown)
    } finally {
      executable.mockRestore()
      launch.mockRestore()
    }
  }

  test("uses Playwright's own Chromium when it is installed", async () => {
    expect(await launchOptions(process.execPath, undefined)).toEqual({ executablePath: undefined })
  })

  test('SHOT_CHROME_PATH overrides every other choice', async () => {
    expect(await launchOptions(process.execPath, '/custom/chrome')).toEqual({
      executablePath: '/custom/chrome'
    })
  })

  test("passes the caller's launch options through", async () => {
    expect(await launchOptions(process.execPath, undefined, { args: ['--disable-gpu'] })).toEqual({
      args: ['--disable-gpu'],
      executablePath: undefined
    })
  })
})
