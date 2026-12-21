#!/usr/bin/env bun
/**
 * workers-builds — the commands that build and deploy our two Workers
 * (ADR-033 §4), the kit's `deployPreset` (`kithtown/gates/workers-builds`)
 * with Salvage Union's settings. `deploy.yml`
 * (the shared Deploy from jrvs-works/ci) calls them once CI is green, naming
 * the branch and commit as `WORKERS_CI_BRANCH` and `WORKERS_CI_COMMIT_SHA`
 * (Cloudflare Workers Builds' names, from when it ran them), so what a deploy
 * does is reviewed here, in git:
 *
 *   site job (su-srd)          build     bun tools/workers-builds.ts build
 *                              deploy    bun tools/workers-builds.ts deploy
 *                              preview   bun tools/workers-builds.ts preview
 *   bot job (su-discord-bot)   deploy    bun tools/workers-builds.ts deploy-bot
 *
 * - `build`: the site's one build. Its commit is `WORKERS_CI_COMMIT_SHA`;
 *   off `main` its origin is the branch's Preview, so every absolute link
 *   names the Preview (`VITE_SITE_ORIGIN`, `constants.ts`). The changelog is
 *   `main`'s history (ADR-041), so a shallow clone is deepened first.
 * - `deploy` (`main`): the shared database's migrations, `wrangler deploy`,
 *   then the production smoke list. A failed smoke fails the build.
 * - `preview` (a PR branch labelled `preview`): the Previews' database, then
 *   `wrangler preview` under the same name `build` derived, and a check that
 *   the Preview answers at the origin the build linked to. A Preview missing
 *   one of the base config's secrets is remade; if the base config's secrets
 *   can't be listed, the build fails rather than guess.
 * - `deploy-bot`: the bot's `wrangler deploy`, then its slash commands, with
 *   `DISCORD_TOKEN` (`SU_DISCORD_TOKEN` in 1Password).
 *
 * The deploy holds the kith-town-ci Cloudflare token (`CLOUDFLARE_API_TOKEN`,
 * D1 Edit included); nothing here prints a secret.
 *
 * Usage: bun tools/workers-builds.ts <build|deploy|preview|deploy-bot>
 */

import { join, resolve } from 'node:path'
import type { BuildEnv, Shell } from 'kithtown/gates/workers-builds'
import {
  deployBuildEnv,
  deployPreset,
  previewName as kitPreviewName,
  previewOrigin as kitPreviewOrigin,
  nodeShell,
  workersBuilds,
} from 'kithtown/gates/workers-builds'

export type { Shell }

const ROOT = resolve(import.meta.dir, '..')
const BOT = join(ROOT, 'apps/discord-bot')

/** The site's Worker, and the account's workers.dev subdomain its Previews answer on. */
const WORKER = 'su-srd'
const WORKERS_DEV = 'alxjrvs.workers.dev'

/**
 * A branch's Preview name: a DNS label, so `<name>-su-srd.<subdomain>` is its
 * host and the build can link to it before it exists. The auth handoff
 * accepts any such host (`PREVIEW_SUFFIX`, `worker/auth/index.ts`).
 */
export const previewName = (branch: string): string => kitPreviewName(branch, WORKER)

/** Where a Preview of that name answers. */
export const previewOrigin = (name: string): string => kitPreviewOrigin(name, WORKER, WORKERS_DEV)

/** The real one: processes run from the repo root. */
export const SHELL: Shell = nodeShell(ROOT)

const PRESET = {
  root: ROOT,
  site: {
    dir: 'apps/web',
    commitVar: 'VITE_COMMIT_REF',
    // The changelog page is main's history (ADR-041): a shallow clone is deepened first.
    fullHistory: true,
    // The build photographs every reference card in Chromium (apps/web/astro/build/ogCards.ts):
    // the deploy runner has none until this. A laptop's build uses its own (gates/lib/chromium).
    beforeBuild: (_env: BuildEnv, sh: Shell) =>
      sh.run(['bunx', 'playwright', 'install', 'chromium', '--only-shell']),
    database: {
      production: 'su-shared',
      preview: 'su-shared-preview',
      migrate: (name: string, sh: Shell) => sh.run(['bun', 'tools/d1-migrate.ts', name]),
    },
    preview: { worker: WORKER, subdomain: WORKERS_DEV, originVar: 'VITE_SITE_ORIGIN' },
    afterDeploy: (_env: BuildEnv, sh: Shell) => sh.run(['bash', 'tools/smoke-production.sh']),
  },
  bot: {
    dir: 'apps/discord-bot',
    afterDeploy(_env: BuildEnv, sh: Shell) {
      // The application id is public, written once in the bot's wrangler.jsonc.
      const id = sh
        .file(join(BOT, 'wrangler.jsonc'))
        .match(/"DISCORD_APPLICATION_ID":\s*"(\d+)"/)?.[1]
      if (!id) throw new Error('no DISCORD_APPLICATION_ID in apps/discord-bot/wrangler.jsonc')
      sh.run(['bun', 'run', 'deploy-commands:global'], { cwd: BOT, env: { DISCORD_CLIENT_ID: id } })
    },
  },
}

/** The variables the site's build reads: its commit, and off `main` its Preview's origin. */
export function buildEnv(env: BuildEnv, branch: string, sha: string): Record<string, string> {
  return deployBuildEnv(PRESET, branch, env.WORKERS_CI_COMMIT_SHA || sha)
}

const commands = deployPreset(PRESET)
const deployBot = commands['deploy-bot']
const kitBuild = commands.build

const run = workersBuilds(
  {
    ...commands,
    // Refused when git cannot answer: the kit would build the changelog from a shallow clone,
    // or name the release 'unknown'.
    build: (env, sh) => {
      if (sh.read(['git', 'rev-parse', '--is-shallow-repository']) == null)
        throw new Error(
          'git cannot say whether the clone is shallow: the changelog needs its history'
        )
      if (!env.WORKERS_CI_COMMIT_SHA && !sh.read(['git', 'rev-parse', 'HEAD'])?.trim())
        throw new Error('no commit: WORKERS_CI_COMMIT_SHA is unset and git rev-parse HEAD failed')
      kitBuild?.(env, sh)
    },
    // Refused before anything ships: without the token the slash commands could not be registered.
    'deploy-bot': (env, sh) => {
      if (!env.DISCORD_TOKEN) {
        throw new Error(
          'no DISCORD_TOKEN (SU_DISCORD_TOKEN in the kith-town-ci 1Password Environment), so the slash commands could not be registered'
        )
      }
      deployBot?.(env, sh)
    },
  },
  { script: 'bun tools/workers-builds.ts' }
)

export function cli(
  argv: readonly string[] = process.argv.slice(2),
  env: BuildEnv = process.env,
  sh: Shell = SHELL
): number {
  return run(argv, env, sh)
}

if (import.meta.main) process.exit(cli())
