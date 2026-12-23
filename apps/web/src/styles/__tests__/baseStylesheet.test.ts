import { describe, expect, test } from 'bun:test'
import { buildBaseStylesheet, emitBaseStylesheet } from '../baseStylesheet'

describe('the base stylesheet', () => {
  test('builds one hashed stylesheet under /assets/, with no face but the Google button’s', async () => {
    const base = await buildBaseStylesheet()
    expect(base.href).toMatch(/^\/assets\/base-[\w-]+\.css$/)
    const css = String(base.files.find(file => `/${file.fileName}` === base.href)?.source)
    // The package entry's layers; the site's faces are each document's (`Fonts.astro`).
    expect(css).toContain('@layer su-reset')
    // The kit's "Sign in with Google" button brings Google's own letters, served from
    // here (the CSP's `font-src 'self'`), never inlined.
    // The stand-ins (`fonts.css`) are the reader's own faces, and fetch nothing.
    const faces = css.match(/@font-face\{[^}]+/g) ?? []
    expect(
      faces.filter(face => face.includes('url(')).map(face => /font-family:[^;]+/.exec(face)?.[0])
    ).toEqual(['font-family:Google Sans Button'])
    const fonts = base.files.map(file => file.fileName).filter(name => name !== base.href.slice(1))
    expect(fonts).toEqual([expect.stringMatching(/^assets\/google-sans-[\w-]+\.woff2$/)])
    expect(css).toContain(`url(/${fonts[0]})`)
  }, 30_000)

  test('is built once per process', () => {
    expect(buildBaseStylesheet()).toBe(buildBaseStylesheet())
  })

  test("srd's plugin emits every file into its bundle at its own name", async () => {
    const emitted: string[] = []
    const plugin = emitBaseStylesheet()
    const generate = plugin.generateBundle as unknown as (this: unknown) => Promise<void>
    await generate.call({
      emitFile: ({ fileName }: { fileName: string }) => emitted.push(fileName)
    })
    const { files } = await buildBaseStylesheet()
    expect(emitted).toEqual(files.map(file => file.fileName))
  }, 30_000)
})
