import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Shell } from '../workers-builds'
import { cli, DATABASE_IDS, SHELL } from '../workers-builds'

type Call = { cmd: string; cwd?: string; env?: Record<string, string | undefined> }

/** A shell that records what it ran and answers reads from `reads` (a missing key fails). */
function fakeShell(reads: Record<string, string> = {}, files: Record<string, string> = {}) {
  const calls: Call[] = []
  const sh: Shell = {
    run(cmd, opts = {}) {
      calls.push({ cmd: cmd.join(' '), cwd: opts.cwd, env: opts.env })
    },
    read(cmd) {
      return reads[cmd.join(' ')] ?? null
    },
    file(path) {
      const hit = Object.entries(files).find(([end]) => path.endsWith(end))
      if (!hit) throw new Error(`no file ${path}`)
      return hit[1]
    }
  }
  return { sh, calls, ran: () => calls.map(c => c.cmd) }
}

const GIT = {
  'git rev-parse --is-shallow-repository': 'false\n',
  'git rev-parse HEAD': 'abcdef1234567890\n'
}

describe('cli', () => {
  // Each refusal is printed for the build log; keep it out of the run's output.
  let logged: ReturnType<typeof spyOn>
  beforeEach(() => {
    logged = spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => logged.mockRestore())

  it('names its commands when given none', () => {
    expect(cli([], {})).toBe(2)
  })

  it('never deploys off main', () => {
    expect(cli(['deploy'], { WORKERS_CI_BRANCH: 'claude/x' })).toBe(1)
    expect(cli(['deploy-bot'], { WORKERS_CI_BRANCH: 'claude/x' })).toBe(1)
    expect(cli(['deploy'], { WORKERS_CI_BRANCH: 'claude/x', TARGET: 'staging' })).toBe(1)
  })

  it('refuses to ship the bot without its token', () => {
    expect(cli(['deploy-bot'], { WORKERS_CI_BRANCH: 'main' })).toBe(1)
  })
})

describe('the commands', () => {
  let logged: ReturnType<typeof spyOn>[]
  beforeEach(() => {
    logged = [spyOn(console, 'log'), spyOn(console, 'error')].map(s =>
      s.mockImplementation(() => {})
    )
  })
  afterEach(() => {
    for (const s of logged) s.mockRestore()
  })

  it('builds main for production at the build commit, deepening a shallow clone', () => {
    const { sh, calls, ran } = fakeShell({
      ...GIT,
      'git rev-parse --is-shallow-repository': 'true\n'
    })
    expect(cli(['build'], { WORKERS_CI_BRANCH: 'main', WORKERS_CI_COMMIT_SHA: 'sha1' }, sh)).toBe(0)
    expect(ran()).toEqual(['git fetch --unshallow --no-tags origin', 'bun --filter web build'])
    expect(calls[1]?.env).toEqual({ VITE_COMMIT_REF: 'sha1' })
  })

  it('refuses to build when git cannot answer, rather than ship a shallow or unnamed build', () => {
    const shallowUnknown = fakeShell({ 'git rev-parse HEAD': 'sha1\n' })
    expect(cli(['build'], { WORKERS_CI_BRANCH: 'main' }, shallowUnknown.sh)).toBe(1)
    expect(shallowUnknown.ran()).toEqual([])
    const noCommit = fakeShell({ 'git rev-parse --is-shallow-repository': 'false\n' })
    expect(cli(['build'], { WORKERS_CI_BRANCH: 'main' }, noCommit.sh)).toBe(1)
    expect(noCommit.ran()).toEqual([])
  })

  it("on a CI runner, installs Playwright's Chromium first: the build photographs the reference cards", () => {
    const { sh, ran } = fakeShell(GIT)
    expect(cli(['build'], { CI: 'true', WORKERS_CI_BRANCH: 'main' }, sh)).toBe(0)
    expect(ran()).toEqual([
      'bunx playwright install chromium --only-shell',
      'bun --filter web build'
    ])
  })

  it('on Workers Builds (WORKERS_CI, no CI), installs it too', () => {
    const { sh, ran } = fakeShell(GIT)
    expect(cli(['build'], { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'main' }, sh)).toBe(0)
    expect(ran()).toEqual([
      'bunx playwright install chromium --only-shell',
      'bun --filter web build'
    ])
  })

  it('fails when git cannot answer', () => {
    expect(cli(['build'], {}, fakeShell().sh)).toBe(1)
  })

  const built = (name: string) => ({
    'wrangler.json': JSON.stringify({ name }),
    'staging.sql': readFileSync(join(import.meta.dir, '../../apps/web/staging.sql'), 'utf8')
  })

  it('deploys main: migrations, the Worker, then the smoke list', () => {
    const { sh, ran } = fakeShell({}, built('su-srd'))
    expect(cli(['deploy'], { WORKERS_CI_BRANCH: 'main' }, sh)).toBe(0)
    expect(ran()).toEqual([
      'bunx cf d1 migrations apply 10bc74c2-6953-42f3-875b-71dd62f54856 --dir migrations',
      'bunx wrangler deploy',
      'bash tools/smoke-production.sh --settle 30'
    ])
  })

  it('migrates the databases the Worker binds, from its folder', () => {
    const config = readFileSync(join(import.meta.dir, '../../apps/web/wrangler.jsonc'), 'utf8')
    const bound = config.matchAll(/"database_name": "([^"]+)",\s*"database_id": "([^"]+)"/g)
    expect(Object.fromEntries([...bound].map(m => [m[1], m[2]]))).toEqual(DATABASE_IDS)
    const { sh, calls } = fakeShell({}, built('su-srd'))
    expect(cli(['deploy'], { WORKERS_CI_BRANCH: 'main' }, sh)).toBe(0)
    expect(calls[0]?.cwd).toEndWith('apps/web')
  })

  it('a staging deploy touches staging alone, and refuses a production build', () => {
    const env = { WORKERS_CI_BRANCH: 'main', TARGET: 'staging' }
    const { sh, ran } = fakeShell({}, built('su-srd-staging'))
    expect(cli(['deploy'], env, sh)).toBe(0)
    expect(ran()).toEqual([
      'bunx wrangler d1 execute su-shared-staging --remote --yes --env staging --command DROP TRIGGER IF EXISTS staging_game;',
      'bunx cf d1 migrations apply 22c65062-40d5-4af8-9c81-c3ab6a6132e1 --dir migrations',
      expect.stringMatching(
        /^bunx wrangler d1 execute su-shared-staging .* --file .*apps\/web\/staging\.sql$/
      ),
      'bunx wrangler deploy --env staging'
    ])
    const wrong = fakeShell({}, built('su-srd'))
    expect(cli(['deploy'], env, wrong.sh)).toBe(1)
    expect(wrong.ran()).toEqual([])
  })

  it('a staging bot needs no token and registers no commands: they are the live bot’s', () => {
    const { sh, ran } = fakeShell()
    expect(cli(['deploy-bot'], { WORKERS_CI_BRANCH: 'main', TARGET: 'staging' }, sh)).toBe(0)
    expect(ran()).toEqual(['bunx wrangler deploy --env staging'])
  })

  it('deploys the bot, then its slash commands under its public application id', () => {
    const { sh, calls, ran } = fakeShell(
      {},
      { 'wrangler.jsonc': '"DISCORD_APPLICATION_ID": "123"' }
    )
    expect(cli(['deploy-bot'], { WORKERS_CI_BRANCH: 'main', DISCORD_TOKEN: 't' }, sh)).toBe(0)
    expect(ran()).toEqual(['bunx wrangler deploy', 'bun run deploy-commands:global'])
    expect(calls[1]?.env).toEqual({ DISCORD_CLIENT_ID: '123' })
  })

  it('stops the bot when its config names no application', () => {
    const { sh } = fakeShell({}, { 'wrangler.jsonc': '{}' })
    expect(cli(['deploy-bot'], { WORKERS_CI_BRANCH: 'main', DISCORD_TOKEN: 't' }, sh)).toBe(1)
  })
})

describe('the real shell', () => {
  it('runs, reads and fails as the commands expect', () => {
    const logged = spyOn(console, 'log').mockImplementation(() => {})
    SHELL.run(['true'])
    expect(() => SHELL.run(['false'])).toThrow()
    logged.mockRestore()
    expect(SHELL.read(['echo', 'hi'])).toBe('hi\n')
    expect(SHELL.read(['false'])).toBeNull()
    expect(SHELL.file(import.meta.path)).toContain('the real shell')
  })
})
