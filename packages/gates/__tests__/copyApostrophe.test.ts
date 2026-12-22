import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { apostropheFindings } from '../rules/copyApostrophe'
import { APOSTROPHE_EXEMPTIONS } from '../rules/copyExemptions'

const ROOT = join(import.meta.dir, '../../..')
const words = (file: string, source: string) => apostropheFindings(file, source).map(f => f.word)

describe('one apostrophe (’)', () => {
  test('finds a straight apostrophe between letters in prose, JSX text and a template', () => {
    const source = [
      "const a = 'The world\\'s best mech game'",
      "const b = <p>Don't leave yet</p>",
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the fixture is source text
      "const c = `${name}'s Campaign is ready`"
    ].join('\n')
    expect(words('apps/web/src/x.tsx', source)).toEqual(["world's", "Don't", "'s"])
  })

  test('reads every catalogue string, a lone word and a placeholder included', () => {
    const source = 'export const copy = messages({ a: "Mediator\'s", b: "{name}\'s turn" })'
    expect(words('apps/web/src/messages/x.ts', source)).toEqual(["Mediator's", "'s"])
  })

  test('leaves the typographic apostrophe, quotation marks and code alone', () => {
    const source = [
      "const a = 'The world’s best mech game'",
      "const b = 'She said \\'go now\\' and left'",
      "import x from './it\\'s a path'",
      "console.log('it\\'s only a log line')"
    ].join('\n')
    expect(words('apps/web/src/x.ts', source)).toEqual([])
  })

  test('names the line and the spelling to write', () => {
    const [finding] = apostropheFindings('apps/web/src/x.ts', "\nconst a = 'Now it\\'s your turn'")
    expect(finding?.line).toBe(2)
    expect(finding?.detail).toContain('it’s')
  })

  test('every exemption names a real file that still holds each word, and says why', () => {
    for (const e of APOSTROPHE_EXEMPTIONS) {
      const source = readFileSync(join(ROOT, e.file), 'utf8')
      for (const word of e.words) expect(source, `${e.file}: ${word}`).toContain(word)
      expect(e.reason.length).toBeGreaterThan(40)
    }
  })
})
