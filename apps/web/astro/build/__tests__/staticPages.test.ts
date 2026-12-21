import { describe, expect, it } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { staticPageLinkProblems } from '../staticPages'

function built(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'static-pages-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(dir, file, '..'), { recursive: true })
    writeFileSync(join(dir, file), text)
  }
  return dir
}

describe("public/'s own HTML pages", () => {
  const answers = (path: string): boolean => path.startsWith('/build/mechs')

  it('are checked for dead and UUID links; rendered pages are left to the kit', async () => {
    const dir = built({
      _redirects: '/titans/  /bio-titans/  301\n',
      'index.html': '<a href="/gone/">rendered, not checked here</a>',
      'egg/toast.js': '',
      'egg/index.html':
        '<script src="/egg/toast.js"></script><a href="/titans/">t</a><a href="/build/mechs/new">n</a>' +
        '<a href="/nope/">x</a><a href="/chassis/550e8400-e29b-41d4-a716-446655440000/">u</a>'
    })
    try {
      expect(await staticPageLinkProblems(dir, ['/'], answers)).toEqual([
        'dead link: /egg/ → /nope/',
        'dead link: /egg/ → /chassis/550e8400-e29b-41d4-a716-446655440000/',
        'UUID in a link (use the slug): /egg/ → /chassis/550e8400-e29b-41d4-a716-446655440000/'
      ])
    } finally {
      rmSync(dir, { recursive: true })
    }
  })

  it('a build of rendered pages alone has nothing to check', async () => {
    const dir = built({ 'index.html': '<a href="/gone/">x</a>' })
    try {
      expect(await staticPageLinkProblems(dir, [''], answers)).toEqual([])
    } finally {
      rmSync(dir, { recursive: true })
    }
  })
})
