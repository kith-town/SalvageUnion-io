import { describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * `tools/smoke-production.sh` — the one production smoke list.
 *
 * Two properties are asserted. The WIRING: both the production deploy and the
 * nightly job run this script, and the nightly notifier judges that job, so a
 * regression between deploys opens the tracking issue. The FAILURE REPORTING:
 * with every request failing, the script runs all checks, reports each one with
 * a readable status, and exits 1.
 */

const ROOT = join(import.meta.dir, '..', '..')
const SCRIPT = join(ROOT, 'tools', 'smoke-production.sh')
const WORKFLOWS = join(ROOT, '.github', 'workflows')

const workflow = (name: string) => readFileSync(join(WORKFLOWS, name), 'utf-8')

describe('smoke-production wiring', () => {
  test('the production deploy runs the script after the Worker ships', () => {
    // deploy.yml runs `bun tools/workers-builds.ts deploy` (ADR-033 §4), the kit's deployPreset,
    // which runs the site's afterDeploy once the Worker ships; the order itself is asserted in
    // workers-builds.test.ts ("deploys main: migrations, the Worker, then the smoke list").
    const deploy = readFileSync(join(ROOT, 'tools', 'workers-builds.ts'), 'utf-8')
    expect(deploy).toMatch(
      /if \(targetOf\(env\) === 'production'\)\s+sh\.run\(\['bash', 'tools\/smoke-production\.sh', '--settle', '30'\]\)/
    )
  })

  test('the nightly workflow runs it unconditionally and its notifier judges it', () => {
    const nightly = workflow('e2e-nightly.yml')
    const jobs = (Bun.YAML.parse(nightly) as { jobs: Record<string, { if?: string }> }).jobs
    // Strict: no `--settle`, which is the deploy's alone.
    expect(nightly).toMatch(/run: bash tools\/smoke-production\.sh\n/)
    expect(jobs['production-smoke']?.if).toBeUndefined()
    expect(nightly).toMatch(/needs: \[[^\]]*\bproduction-smoke\b[^\]]*\]/)
    // The shared nightly-report judges every needed job: anything but
    // `success` is broken, so a skipped smoke still opens the issue.
    expect(nightly).toContain('uses: alxjrvs/ci/nightly-report@v1')
    expect(nightly).toMatch(/results: \$\{\{ toJSON\(needs\) \}\}/)
  })
})

/** Runs the script with a fake `curl` (and a `sleep` that only counts), and says how it went. */
async function smoke(curl: string, ...args: string[]) {
  const bin = mkdtempSync(join(tmpdir(), 'smoke-bin-'))
  try {
    const fake = (name: string, body: string) => {
      writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}`)
      chmodSync(join(bin, name), 0o755)
    }
    fake('curl', curl)
    fake('sleep', `echo x >> "${bin}/slept"\nexec /bin/sleep 0.2\n`)
    const proc = Bun.spawn(['bash', SCRIPT, ...args], {
      cwd: ROOT,
      env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` },
      stdout: 'pipe',
      stderr: 'pipe'
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited
    ])
    const slept = existsSync(join(bin, 'slept'))
    return { stdout, stderr, exitCode, slept }
  } finally {
    rmSync(bin, { recursive: true, force: true })
  }
}

/** Behaves like a transport failure: it still prints the -w status (`000`) and exits non-zero. */
const UNREACHABLE = 'for a in "$@"; do [ "$a" = "%{http_code}" ] && printf 000; done\nexit 7\n'

const failures = (stderr: string) => stderr.split('\n').filter(line => line.includes('FAIL'))

describe('smoke-production failure reporting', () => {
  test('an unreachable production reports every check as 000 and exits 1', async () => {
    const { stderr, exitCode, slept } = await smoke(UNREACHABLE)
    expect(exitCode).toBe(1)
    // Every check ran rather than the first failure aborting the script.
    expect(stderr).toContain('FAIL srd home — wanted 200, got 000\n')
    expect(stderr).toContain(
      'FAIL bot reachable by Discord and answering a command — wanted 200, got 000\n'
    )
    expect(stderr).toContain("FAIL artwork origin robots.txt has no 'Disallow: /'")
    expect(stderr).not.toContain('000000')
    // Without `--settle`, one answer each.
    expect(slept).toBe(false)
  })

  test('`--settle` tries again for that long in all, then reports the same failures', async () => {
    const strict = await smoke(UNREACHABLE)
    const settled = await smoke(UNREACHABLE, '--settle', '1')
    expect(settled.slept).toBe(true)
    expect(settled.exitCode).toBe(1)
    expect(failures(settled.stderr)).toEqual(failures(strict.stderr))
  })

  test('`--settle` without a number is refused, and never passes a broken site', async () => {
    for (const args of [['--settle'], ['--settle', 'soon']]) {
      const { stderr, exitCode } = await smoke(UNREACHABLE, ...args)
      expect(exitCode).toBe(1)
      expect(stderr).toBe('--settle needs a number of seconds\n')
    }
    expect((await smoke(UNREACHABLE, '--settle', '00')).exitCode).toBe(1)
  })

  test('`--settle` passes a check that comes right', async () => {
    // Every address blips once, then answers the 200 `srd home` wants.
    const once = `n="$(dirname "$0")/$(printf %s "\${!#}" | tr -c 'a-z0-9' _)"
if [ -e "$n" ]; then printf 200; else : > "$n"; printf 503; fi
`
    const blipped = 'FAIL srd home — wanted 200, got 503'
    expect((await smoke(once)).stderr).toContain(blipped)
    const settled = await smoke(once, '--settle', '1')
    expect(settled.stderr).not.toContain('srd home')
    expect(settled.stdout).toContain('ok   srd home (200)')
  })
})
