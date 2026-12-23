import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { frameFindings, mainFindings } from '../rules/splitPages'

/** The `split-pages` rule set against fixtures: who may draw a page's `<main>`, and which page has a frame. */

let root = ''
const roots: string[] = []
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'split-pages-'))
  roots.push(root)
})
afterAll(() => {
  for (const made of roots) rmSync(made, { recursive: true, force: true })
})
const write = (rel: string, source: string) => {
  const file = join(root, 'apps/web/src', rel)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, source)
}

describe('page-main', () => {
  test('a page with its own main is a finding; a frame’s, a comment’s and a test’s are not', () => {
    write('frame.tsx', 'export const F = () => <main />')
    write('page.tsx', '/** Its `<main>` is the frame’s. */\nexport const P = () => <main />')
    write('said.tsx', '/** Its `<main>` is the frame’s. */\nexport const S = () => <div />')
    write('__tests__/page.test.tsx', 'const T = () => <main />')
    expect(mainFindings(root, { 'frame.tsx': 'the frame' })).toEqual([
      { file: 'apps/web/src/page.tsx', line: 2, detail: '<main> outside the frames' }
    ])
  })

  test('a component that may be a <main> is one; a name for a pane is not', () => {
    write('a.tsx', "const Root = embed ? 'div' : 'main'\nexport const S = () => <Root />")
    write('b.tsx', "const Root = (a ? 'div' : 'main') as ElementType")
    write('d.tsx', "export const S = () => React.createElement('main', null)")
    write('c.tsx', 'export const FIRST_PANE = \'main\'\nexport const S = () => <Pane id="main" />')
    expect(
      mainFindings(root, {})
        .map(f => f.file)
        .sort()
    ).toEqual(['apps/web/src/a.tsx', 'apps/web/src/b.tsx', 'apps/web/src/d.tsx'])
  })

  test('a file listed that draws none any more is a finding', () => {
    write('old.tsx', 'export const O = () => <div />')
    expect(mainFindings(root, { 'old.tsx': 'not split yet' }).map(f => f.detail)).toEqual([
      'OWN_MAIN lists old.tsx, which draws no <main> of its own: take it out'
    ])
  })
})

describe('page-frame', () => {
  const page = 'export const P = () => <div />'

  test('every page is listed, and a listed page exists', () => {
    write('routes/a.tsx', page)
    write('routes/__root.tsx', page)
    write('reference/pages/b.page.tsx', page)
    write('reference/pages/helper.tsx', page)
    expect(frameFindings(root, { 'routes/a.tsx': 'a wait', 'routes/old.tsx': 'a wait' })).toEqual([
      {
        file: 'apps/web/src/reference/pages/b.page.tsx',
        line: 1,
        detail: 'a page PAGES does not list'
      },
      {
        file: 'packages/gates/rules/splitPages.ts',
        line: 1,
        detail: 'PAGES lists routes/old.tsx, which is gone'
      }
    ])
  })

  test('each file named for a page opens a frame; a sheet is one only with its pages', () => {
    write('routes/a.tsx', page)
    write('Split.tsx', 'export const S = () => <SplitPage />')
    write('Frame.tsx', 'export const F = () => <SplitFrame />')
    write('Mech.tsx', 'export const M = () => <LiveSheet pages={PAGES} />')
    write('Npc.tsx', 'export const N = () => <LiveSheet name="N" />')
    write('Bare.tsx', '/** Was a `<SplitPage>`. */\nexport const B = () => <div />')
    const files = ['Split.tsx', 'Frame.tsx', 'Mech.tsx', 'Npc.tsx', 'Bare.tsx', 'Gone.tsx']
    expect(frameFindings(root, { 'routes/a.tsx': files }).map(f => f.file)).toEqual([
      'apps/web/src/Npc.tsx',
      'apps/web/src/Bare.tsx',
      'apps/web/src/Gone.tsx'
    ])
  })
})
