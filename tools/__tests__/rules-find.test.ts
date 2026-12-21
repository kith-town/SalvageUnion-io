import { afterAll, afterEach, describe, expect, spyOn, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { main, sources } from '../rules-find'

const temps: string[] = []
afterAll(() => {
  for (const t of temps) rmSync(t, { recursive: true, force: true })
})

/** An extract directory: file name to its pages. */
function extract(files: Record<string, string[]>, raw: Record<string, string[]> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'rules-find-'))
  temps.push(dir)
  const write = (path: string, pages: string[]) =>
    writeFileSync(path, pages.map((p, i) => `<!-- page ${i + 1} -->\n${p}`).join('\n\n'))
  for (const [name, pages] of Object.entries(files)) write(join(dir, name), pages)
  mkdirSync(join(dir, 'raw'))
  for (const [name, pages] of Object.entries(raw)) write(join(dir, 'raw', name), pages)
  return dir
}

describe('sources', () => {
  const files = [
    'Salvage Union Digital Edition 2.0a.txt',
    'Salvage Union Digital Edition 2.0.txt',
    'False Flag Digital Edition 2.0a.txt',
    'We Were Here First Digital Edition 2.0.txt',
    'SUSS Core Rulebook 1.1.txt',
    'Leyline Changelog Errata.txt',
  ]

  test('defaults to the latest edition of each book, when it is 2.0a', () => {
    expect(sources(files, false)).toEqual([
      { label: 'Core Book', file: 'Salvage Union Digital Edition 2.0a.txt' },
      { label: 'False Flag', file: 'False Flag Digital Edition 2.0a.txt' },
      { label: 'Errata', file: 'Leyline Changelog Errata.txt' },
    ])
  })

  test('--all takes every text, labelled by file name', () => {
    expect(sources(files, true).map((s) => s.label)).toEqual(files.map((f) => f.slice(0, -4)))
  })
})

describe('main', () => {
  const core = 'Salvage Union Digital Edition 2.0a.txt'
  const old = 'Salvage Union Digital Edition 2.0.txt'

  afterEach(() => {
    process.exitCode = 0
  })

  /** Runs the command against `dir`, returning what it printed and its exit code. */
  function run(args: string[], dir: string | undefined) {
    const out = spyOn(console, 'log').mockImplementation(() => undefined)
    const err = spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      process.exitCode = 0
      main(args, () => dir)
      return {
        out: out.mock.calls.map((c) => String(c[0])),
        err: err.mock.calls.map((c) => String(c[0])),
        code: process.exitCode,
      }
    } finally {
      out.mockRestore()
      err.mockRestore()
    }
  }

  test('prints each hit, a summary, then the file each book is', () => {
    const dir = extract({ [core]: ['no hit', 'over your Heat\nCapacity.'], [old]: ['Heat Cap'] })
    const { out, code } = run(['heat', 'cap'], dir)
    expect(code).toBe(0)
    expect(out[0]).toBe('Core Book p.2: over your Heat Capacity.')
    expect(out[1]).toContain('1 passage with "heat cap" in 1 text (flow layer,')
    expect(out[1]).toContain('--all searches every text.')
    expect(out[2]).toBe('Core Book = Salvage Union Digital Edition 2.0a')
  })

  test('cites a hyphen split across a column break as one word', () => {
    const dir = extract({ [core]: ['it compen-\n\nsates'] })
    expect(run(['compensates'], dir).out[0]).toBe('Core Book p.1: it compensates')
  })

  test('--all searches every text; --raw reads the raw layer', () => {
    const dir = extract(
      { [core]: ['Heat Check'], [old]: ['a Heat Check'] },
      { [core]: ['the Heat Check'] }
    )
    const { out } = run(['heat', 'check', '--all', '--raw'], dir)
    expect(out.slice(0, 2).sort()).toEqual([
      'Salvage Union Digital Edition 2.0 p.1: a Heat Check',
      'Salvage Union Digital Edition 2.0a p.1: the Heat Check',
    ])
    expect(out[2]).toContain('2 passages with "heat check" in 2 texts (raw layer,')
    expect(out[2]).not.toContain('--all searches')
    expect(out).toHaveLength(3)
  })

  test('--limit caps the hits shown and says how to see them all', () => {
    const dir = extract({ [core]: ['Heat one', 'Heat two', 'Heat three'] })
    const { out } = run(['heat', '--limit=2'], dir)
    expect(out.slice(0, 2)).toEqual(['Core Book p.1: Heat one', 'Core Book p.2: Heat two'])
    expect(out[2]).toContain('3 passages')
    expect(out[2]).toContain('Showing 2: --limit=0 prints all.')
    expect(run(['heat', '--limit=0'], dir).out).toHaveLength(5)
  })

  test.each([
    [[]],
    [['--all']],
    [['heat', '--frob']],
    [['heat', '--limit=-1']],
    [['heat', '--limit=two']],
    [['\u00ad']],
  ])('refuses %p with the usage line', (args) => {
    const { out, err, code } = run(args, extract({ [core]: ['Heat'] }))
    expect(code).toBe(2)
    expect(err[0]).toStartWith('Usage: kithtown-rules find')
    expect(out).toEqual([])
  })

  test('cites no page for text before the first page marker', () => {
    const dir = extract({})
    writeFileSync(join(dir, core), 'Heat preface\n<!-- page 1 -->\nHeat Cap')
    const { out } = run(['heat'], dir)
    expect(out[0]).toBe('Core Book p.1: Heat Cap')
    expect(out[1]).toContain('1 passage with "heat"')
  })

  test('says where to get the extract when there is none', () => {
    const { err, code } = run(['heat'], undefined)
    expect(code).toBe(1)
    expect(err[0]).toContain('No rules extract')
  })
})
