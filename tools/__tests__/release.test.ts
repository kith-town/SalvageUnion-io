import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ReleaseDeps } from '../release'
import { githubApi, liveDeps, main, nextTag, whatChanged } from '../release'

const ROOT = join(import.meta.dir, '..', '..')
const SHA = 'abc123'
const REPO = 'kith-town/SalvageUnion-io'

const BODY = [
  '<!-- attribution -->',
  '## Summary',
  '',
  'Not this.',
  '',
  '## What changed',
  '',
  'The refresh.',
  '',
  '### Features',
  '',
  '* A feature that closes the page in colour.',
  '',
  'Closes #1250, closes #1251',
  '',
  '## Also closes',
  '',
  '- Closes #1062: a plan.'
].join('\n')

type Call = { method: string; path: string; body?: unknown }

function harness(routes: Record<string, unknown>): {
  deps: ReleaseDeps
  calls: Call[]
  out: string[]
  err: string[]
} {
  const calls: Call[] = []
  const out: string[] = []
  const err: string[] = []
  const deps: ReleaseDeps = {
    api: async (method, path, body) => {
      calls.push({ method, path, body })
      return routes[`${method} ${path}`] ?? null
    },
    repo: REPO,
    log: l => out.push(l),
    error: l => err.push(l)
  }
  return { deps, calls, out, err }
}

type Merge = { sha: string; number: number; title: string; body?: string | null; login?: string }

/** The API after `merges` landed on `main` since v3.0.0, the last of them the pushed commit. */
function since(merges: Merge[], latest = 'v3.0.0'): Record<string, unknown> {
  const head = merges.at(-1)?.sha ?? SHA
  const routes: Record<string, unknown> = {
    [`GET /repos/${REPO}/releases/latest`]: { tag_name: latest },
    [`GET /repos/${REPO}/compare/${latest}...${head}?per_page=100&page=1`]: {
      status: 'ahead',
      total_commits: merges.length,
      commits: merges.map(m => ({ sha: m.sha }))
    },
    [`POST /repos/${REPO}/releases`]: { html_url: 'https://github.com/r/next' }
  }
  for (const { sha, number, title, body = BODY, login = 'alxjrvs' } of merges) {
    routes[`GET /repos/${REPO}/commits/${sha}/pulls`] = [
      {
        number,
        title,
        body,
        merged_at: '2026-10-15T00:00:00Z',
        merge_commit_sha: sha,
        user: { login }
      }
    ]
  }
  return routes
}

const posted = (calls: Call[]) => calls.find(c => c.method === 'POST')?.body

describe('whatChanged', () => {
  test('takes the section up to the next ## heading, without Closes lines', () => {
    expect(whatChanged(BODY)).toBe(
      'The refresh.\n\n### Features\n\n* A feature that closes the page in colour.'
    )
  })

  test('runs to the end when it is the last section, and reads CRLF bodies', () => {
    expect(whatChanged('## What changed\r\n\r\nAll of it.\r\n')).toBe('All of it.')
  })

  test('is empty when the body has no such section', () => {
    expect(whatChanged('## Summary\n\nNothing.')).toBe('')
  })

  test("is #1344's section from its first line through Before you play", () => {
    // The section the owner chose as the 3.0.0 notes, shaped like the PR body.
    const notes = whatChanged(
      '## What changed\n\nThe Workshop Manual refresh.\n\n### Before you play\n\n* Sign in again.\n\nCloses #1250, closes #1306\n\n## Also closes\n'
    )
    expect(notes.startsWith('The Workshop Manual refresh.')).toBe(true)
    expect(notes.endsWith('* Sign in again.')).toBe(true)
  })
})

describe('nextTag', () => {
  test.each([
    ['v4.97.0', ['fix(web): a'], 'v4.97.1'],
    ['v4.97.3', ['feat(web): a'], 'v4.98.0'],
    ['v4.97.3', ['feat(web)!: a'], 'v5.0.0'],
    ['v4.97.3', ['fix!: a'], 'v5.0.0'],
    ['v4.97.3', ['chore: a', 'feat: b', 'fix(bot): c'], 'v4.98.0'],
    ['v4.9.9', ['docs: feat: not one'], 'v4.9.10'],
    ['production', ['fix: a'], null]
  ] as const)('%s and %j make %p', (latest, titles, expected) => {
    expect(nextTag(latest, titles)).toBe(expected)
  })
})

describe('main', () => {
  test('publishes the next version on the pushed commit with the What changed notes', async () => {
    const { deps, calls, out } = harness(
      since([{ sha: SHA, number: 1344, title: 'feat(web): colour' }])
    )
    expect(await main(['--sha', SHA], deps)).toBe(0)
    expect(posted(calls)).toEqual({
      tag_name: 'v3.1.0',
      target_commitish: SHA,
      name: 'v3.1.0',
      body: whatChanged(BODY),
      make_latest: 'true'
    })
    expect(out.join('\n')).toContain('published v3.1.0 from #1344')
  })

  test('releases every merge since the latest release at once, each under its title', async () => {
    const { deps, calls } = harness(
      since([
        { sha: 'one', number: 1, title: 'feat(web): one', body: '## What changed\n\nFirst.' },
        { sha: 'dep', number: 2, title: 'chore(deps): bump', login: 'dependabot[bot]' },
        { sha: SHA, number: 3, title: 'fix(bot): two', body: '## What changed\n\nSecond.' }
      ])
    )
    expect(await main(['--sha', SHA], deps)).toBe(0)
    expect(posted(calls)).toMatchObject({
      tag_name: 'v3.1.0',
      target_commitish: SHA,
      body: '## feat(web): one (#1)\n\nFirst.\n\n## fix(bot): two (#3)\n\nSecond.'
    })
  })

  test('reads every page of a long comparison', async () => {
    const page = (n: number, from: number) => ({
      status: 'ahead',
      total_commits: 101,
      commits: Array.from({ length: n }, (_, i) => ({ sha: `c${from + i}` }))
    })
    const compare = `GET /repos/${REPO}/compare/v3.0.0...c100?per_page=100&page=`
    const { deps, calls } = harness({
      ...since([{ sha: 'c100', number: 9, title: 'fix: last' }]),
      [`${compare}1`]: page(100, 0),
      [`${compare}2`]: page(1, 100)
    })
    expect(await main(['--sha', 'c100'], deps)).toBe(0)
    expect(posted(calls)).toMatchObject({ tag_name: 'v3.0.1' })
  })

  test('a PR with no What changed section is released by its title', async () => {
    const { deps, calls } = harness(
      since([{ sha: SHA, number: 5, title: 'fix(web): the seam', body: null }])
    )
    expect(await main(['--sha', SHA], deps)).toBe(0)
    expect(posted(calls)).toMatchObject({ tag_name: 'v3.0.1', body: 'fix(web): the seam' })
  })

  test.each([
    ['a commit already released', { ...since([]), [`GET /repos/${REPO}/commits/x/pulls`]: [] }],
    [
      "only Dependabot's PRs",
      since([{ sha: SHA, number: 6, title: 'chore: bump', login: 'dependabot[bot]' }])
    ],
    [
      'a commit no PR merged',
      {
        ...since([{ sha: SHA, number: 7, title: 'x' }]),
        [`GET /repos/${REPO}/commits/${SHA}/pulls`]: []
      }
    ]
  ])('does nothing for %s', async (_, routes) => {
    const { deps, calls, out } = harness(routes)
    expect(await main(['--sha', SHA], deps)).toBe(0)
    expect(posted(calls)).toBeUndefined()
    expect(out.join('\n')).toContain('Nothing to do')
  })

  test('a dry run prints the notes and publishes nothing', async () => {
    const { deps, calls, out } = harness(since([{ sha: SHA, number: 1344, title: 'fix: a' }]))
    expect(await main(['--sha', SHA, '--dry-run'], deps)).toBe(0)
    expect(posted(calls)).toBeUndefined()
    expect(out.join('\n')).toContain('would publish v3.0.1')
  })

  test.each([
    ['no --sha', [], {}, '--sha <commit> is required'],
    ['no release yet', ['--sha', SHA], {}, 'no release to count from'],
    [
      'a latest release that is not a version',
      ['--sha', SHA],
      since([{ sha: SHA, number: 1, title: 'fix: a' }], 'nightly'),
      'is not vX.Y.Z'
    ]
  ] as const)('fails on %s', async (_, argv, routes, message) => {
    const { deps, calls, err } = harness(routes)
    expect(await main([...argv], deps)).toBe(1)
    expect(posted(calls)).toBeUndefined()
    expect(err.join('\n')).toContain(message)
  })
})

describe('githubApi', () => {
  const fake = (status: number, payload: unknown, seen: Request[] = []) =>
    (async (url: string, init: RequestInit) => {
      seen.push(new Request(url, init))
      return new Response(JSON.stringify(payload), { status })
    }) as unknown as typeof fetch

  test('sends the token and body, and parses the reply', async () => {
    const seen: Request[] = []
    const api = githubApi('tkn', fake(201, { ok: 1 }, seen))
    expect(await api('POST', '/repos/x/releases', { a: 1 })).toEqual({ ok: 1 })
    expect(seen[0]?.url).toBe('https://api.github.com/repos/x/releases')
    expect(seen[0]?.headers.get('authorization')).toBe('Bearer tkn')
    expect(await seen[0]?.json()).toEqual({ a: 1 })
  })

  test('reads a 404 as null and throws on any other failure', async () => {
    expect(await githubApi('t', fake(404, {}))('GET', '/x')).toBeNull()
    await expect(githubApi('t', fake(403, { message: 'no' }))('GET', '/x')).rejects.toThrow(
      'GET /x: 403'
    )
  })
})

describe('liveDeps', () => {
  test('reads the Actions environment', () => {
    expect(liveDeps({ GITHUB_REPOSITORY: 'o/r' }).repo).toBe('o/r')
    expect(liveDeps({}).repo).toBe(REPO)
  })
})

describe('release.yml', () => {
  const workflow = Bun.YAML.parse(
    readFileSync(join(ROOT, '.github', 'workflows', 'release.yml'), 'utf-8')
  ) as {
    on: { push: { branches: string[]; paths?: string[] } }
    permissions: Record<string, string>
    jobs: Record<string, { permissions?: Record<string, string>; steps: { run?: string }[] }>
  }

  test('runs the script on every push to main, reading PRs and writing only contents', () => {
    expect(workflow.on.push.branches).toEqual(['main'])
    expect(workflow.on.push.paths).toBeUndefined()
    expect(workflow.permissions).toEqual({})
    const jobs = Object.values(workflow.jobs)
    expect(jobs).toHaveLength(1)
    expect(jobs[0]?.permissions).toEqual({
      contents: 'write',
      'pull-requests': 'read'
    })
    const run = jobs[0]?.steps.find(s => s.run?.includes('bun tools/release.ts'))?.run ?? ''
    expect(run).toBe('bun tools/release.ts --sha "$SHA"')
  })
})
