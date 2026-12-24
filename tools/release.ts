#!/usr/bin/env bun
/**
 * Number, tag and publish a release on merge — `bun tools/release.ts --sha <commit>`.
 *
 * Run by `.github/workflows/release.yml` on every push to `main` (`--dry-run`, by
 * hand, prints the release instead). It takes the PRs merged since the latest
 * release, numbers the next one from their titles, and publishes it on the
 * pushed commit (which creates the tag), with each PR's **What changed** section
 * as its notes, word for word: no generated notes, and no `Closes #N` lines.
 *
 * ## Why the number is set here
 *
 * Every PR used to carry the next version in the root `package.json`, so each
 * merge made every other open PR take a new one and run CI again, and two PRs
 * that chose the same version lost one release. Here nothing is chosen before the
 * merge. The root `package.json` version stays `0.0.0`: the tag is the version.
 *
 * ## The number
 *
 * The highest change among the merged PRs' conventional-commit titles: `!` before
 * the colon is a major, `feat` a minor, anything else a patch.
 *
 * It releases everything since the latest release, so a run that failed, or that
 * GitHub dropped because a newer one queued, is made good by the next. A PR with no
 * What changed section is listed by its title. Dependabot's PRs, and commits that
 * came with no PR, release nothing on their own.
 *
 * Usage:
 *   bun tools/release.ts --sha <commit> [--dry-run]
 *   (GITHUB_REPOSITORY and GITHUB_TOKEN from the environment)
 */

type Pull = {
  number: number
  title: string
  body: string | null
  merged_at: string | null
  merge_commit_sha: string | null
  user: { login: string } | null
}

type Comparison = { status: string; total_commits: number; commits: { sha: string }[] }

export type ReleaseDeps = {
  /** A GitHub REST call: the parsed JSON, or `null` on 404. Throws on any other failure. */
  api: (method: 'GET' | 'POST', path: string, body?: unknown) => Promise<unknown>
  repo: string
  log: (line: string) => void
  error: (line: string) => void
}

/**
 * The PR body's `## What changed` section, without its heading, up to the next
 * `## ` heading. `Closes #N` lines are dropped.
 */
export function whatChanged(body: string): string {
  const lines = body.replace(/\r\n/g, '\n').split('\n')
  const start = lines.findIndex(l => /^## What changed\s*$/.test(l))
  if (start === -1) return ''
  const rest = lines.slice(start + 1)
  const end = rest.findIndex(l => /^## /.test(l))
  return (end === -1 ? rest : rest.slice(0, end))
    .filter(l => !/^\s*(also )?closes #\d+/i.test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const TAG = /^v(\d+)\.(\d+)\.(\d+)$/

/** The tag after `latest` for PRs with these titles, or null when `latest` is not `vX.Y.Z`. */
export function nextTag(latest: string, titles: readonly string[]): string | null {
  const parts = TAG.exec(latest)
  if (!parts) return null
  const [major = 0, minor = 0, patch = 0] = parts.slice(1).map(Number)
  if (titles.some(t => /^\w+(\([^)]*\))?!:/.test(t))) return `v${major + 1}.0.0`
  if (titles.some(t => /^feat(\([^)]*\))?:/.test(t))) return `v${major}.${minor + 1}.0`
  return `v${major}.${minor}.${patch + 1}`
}

/** One PR's What changed section is the notes as they stand; several each go under their title. */
function releaseNotes(pulls: readonly Pull[]): string {
  const sections = pulls.map(pr => ({ pr, notes: whatChanged(pr.body ?? '') }))
  const [only] = sections
  if (sections.length === 1 && only) return only.notes || only.pr.title
  return sections
    .map(({ pr, notes }) => `## ${pr.title} (#${pr.number})\n\n${notes}`.trim())
    .join('\n\n')
}

/** Commits a page of the compare API holds. */
const PAGE = 100

/** The commits after `tag` up to `sha`, oldest first. None when `sha` is already released. */
async function commitsSince({ api, repo }: ReleaseDeps, tag: string, sha: string) {
  const commits: string[] = []
  for (let page = 1; ; page++) {
    const got = (await api(
      'GET',
      `/repos/${repo}/compare/${tag}...${sha}?per_page=${PAGE}&page=${page}`
    )) as Comparison | null
    if (got === null) throw new Error(`cannot compare ${tag} with ${sha}`)
    commits.push(...got.commits.map(c => c.sha))
    if (got.commits.length < PAGE || commits.length >= got.total_commits) return commits
  }
}

/** The PR each commit merged, without Dependabot's. */
async function mergedPulls({ api, repo }: ReleaseDeps, commits: readonly string[]) {
  const pulls: Pull[] = []
  for (const sha of commits) {
    const found = ((await api('GET', `/repos/${repo}/commits/${sha}/pulls`)) ?? []) as Pull[]
    const pr = found.find(p => p.merged_at !== null && p.merge_commit_sha === sha)
    if (pr && pr.user?.login !== 'dependabot[bot]') pulls.push(pr)
  }
  return pulls
}

export async function main(argv: string[], deps: ReleaseDeps): Promise<number> {
  const { api, repo, log, error } = deps
  const shaAt = argv.indexOf('--sha')
  const sha = shaAt === -1 ? undefined : argv[shaAt + 1]
  if (!sha) {
    error('release: --sha <commit> is required.')
    return 1
  }

  const latest = (await api('GET', `/repos/${repo}/releases/latest`)) as { tag_name: string } | null
  if (latest === null) {
    error('release: the repository has no release to count from.')
    return 1
  }
  const pulls = await mergedPulls(deps, await commitsSince(deps, latest.tag_name, sha))
  if (pulls.length === 0) {
    log(`release: no PR to release since ${latest.tag_name}. Nothing to do.`)
    return 0
  }
  const tag = nextTag(
    latest.tag_name,
    pulls.map(p => p.title)
  )
  if (tag === null) {
    error(`release: the latest release, "${latest.tag_name}", is not vX.Y.Z.`)
    return 1
  }
  const from = pulls.map(p => `#${p.number}`).join(', ')
  const notes = releaseNotes(pulls)

  if (argv.includes('--dry-run')) {
    log(`release: would publish ${tag} on ${sha} from ${from}:\n\n${notes}`)
    return 0
  }
  const release = (await api('POST', `/repos/${repo}/releases`, {
    tag_name: tag,
    target_commitish: sha,
    name: tag,
    body: notes,
    make_latest: 'true'
  })) as { html_url: string }
  log(`release: published ${tag} from ${from}: ${release.html_url}`)
  return 0
}

/** The REST client `main` gets in Actions: `null` on 404, throws on any other failure. */
export function githubApi(token: string, fetchFn: typeof fetch = fetch): ReleaseDeps['api'] {
  return async (method, path, body) => {
    const res = await fetchFn(`https://api.github.com${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28'
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`)
    return res.json()
  }
}

/** The live dependencies, from the Actions environment. */
export function liveDeps(
  env: Record<string, string | undefined>,
  fetchFn: typeof fetch = fetch
): ReleaseDeps {
  return {
    api: githubApi(env.GITHUB_TOKEN ?? '', fetchFn),
    repo: env.GITHUB_REPOSITORY ?? 'kith-town/SalvageUnion-io',
    log: console.log,
    error: console.error
  }
}

if (import.meta.main) {
  process.exit(await main(process.argv.slice(2), liveDeps(process.env)))
}
