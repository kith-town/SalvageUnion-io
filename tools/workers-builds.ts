#!/usr/bin/env bun
/**
 * workers-builds — the commands that build and deploy our two Workers
 * (ADR-033 §4), the kit's `deployPreset` (`kithtown/gates/workers-builds`)
 * with Salvage Union's settings. `deploy.yml`
 * (the shared Deploy from alxjrvs/ci) calls them once CI is green, naming
 * the branch and commit as `WORKERS_CI_BRANCH` and `WORKERS_CI_COMMIT_SHA`
 * (Cloudflare Workers Builds' names, from when it ran them), so what a deploy
 * does is reviewed here, in git:
 *
 *   site job (su-srd)          build     bun tools/workers-builds.ts build
 *                              deploy    bun tools/workers-builds.ts deploy
 *   bot job (su-discord-bot)   deploy    bun tools/workers-builds.ts deploy-bot
 *
 * - `build`: the site's one build. Its commit is `WORKERS_CI_COMMIT_SHA`. The
 *   changelog is `main`'s history (ADR-041), so a shallow clone is deepened first.
 * - `deploy` (`main`): the shared database's migrations, the live site's hashed files, `cf deploy`
 *   of that build, then the production smoke list. A failed smoke fails the build.
 * - `deploy-bot`: the bot's `cf build` and `cf deploy`, then its slash commands, with
 *   `DISCORD_TOKEN` (`SU_DISCORD_TOKEN` in 1Password).
 *
 * With `TARGET=staging` each of them is for staging instead (`--mode staging`
 * of each `cloudflare.config.ts`): its links name staging (`VITE_SITE_ORIGIN`), it talks
 * to staging.kith.town alone (`KITH_ORIGIN`), its own database is migrated and
 * then runs `apps/web/staging.sql`, and neither the smoke list (production's
 * addresses) nor the slash commands (the live bot's) run.
 *
 * The deploy holds the kith-town-ci Cloudflare token (`CLOUDFLARE_API_TOKEN`,
 * D1 Edit included); nothing here prints a secret.
 *
 * Usage: bun tools/workers-builds.ts <build|deploy|deploy-bot>
 */

import { join, resolve } from 'node:path'
import type { BuildEnv, DeployPresetOptions, Shell } from 'kithtown/gates/workers-builds'
import { deployPreset, nodeShell, targetOf, workersBuilds } from 'kithtown/gates/workers-builds'
import { DISCORD_APPLICATION_ID } from '../apps/discord-bot/cloudflare.config'
import { DATABASE } from '../apps/web/cloudflare.config'

export type { Shell }

const ROOT = resolve(import.meta.dir, '..')

/** The real one: processes run from the repo root. */
export const SHELL: Shell = nodeShell(ROOT)

/** The kit's commands (`deployPreset`), from Salvage Union's settings. */
export const PRESET = {
  root: ROOT,
  cf: true,
  site: {
    dir: 'apps/web',
    worker: 'su-srd',
    commitVar: 'VITE_COMMIT_REF',
    // The changelog page is main's history (ADR-041): a shallow clone is deepened first.
    fullHistory: true,
    // The build photographs every reference card in Chromium (apps/web/astro/build/ogCards.ts):
    // the deploy runner has none until this. A laptop's build uses its own (gates/lib/chromium).
    beforeBuild: (_env: BuildEnv, sh: Shell) =>
      sh.run(['bunx', 'playwright', 'install', 'chromium', '--only-shell']),
    database: {
      // By id: cf takes no names.
      production: DATABASE.production.id,
      staging: DATABASE.staging.id
    },
    // The last release's styles and scripts stay a day, for a page from just before a deploy.
    carry: {
      production: 'https://salvageunion.io',
      staging: 'https://staging.salvageunion.io',
      prefix: '/assets/'
    },
    staging: {
      worker: 'su-srd-staging',
      vars: {
        KITH_ORIGIN: 'https://staging.kith.town',
        VITE_SITE_ORIGIN: 'https://staging.salvageunion.io'
      },
      sql: 'apps/web/staging.sql'
    },
    afterDeploy(env: BuildEnv, sh: Shell) {
      // The new version takes a moment to reach every location, so a failed check has 30 seconds.
      if (targetOf(env) === 'production')
        sh.run(['bash', 'tools/smoke-production.sh', '--settle', '30'])
    }
  },
  bot: {
    dir: 'apps/discord-bot',
    worker: 'su-discord-bot',
    stagingWorker: 'su-discord-bot-staging',
    afterDeploy(env: BuildEnv, sh: Shell) {
      if (targetOf(env) === 'staging') return
      sh.run(['bun', 'run', 'deploy-commands:global'], {
        cwd: join(ROOT, 'apps/discord-bot'),
        env: { DISCORD_CLIENT_ID: DISCORD_APPLICATION_ID }
      })
    }
  }
} satisfies DeployPresetOptions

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
      if (targetOf(env) === 'production' && !env.DISCORD_TOKEN) {
        throw new Error(
          'no DISCORD_TOKEN (SU_DISCORD_TOKEN in the kith-town-ci 1Password Environment), so the slash commands could not be registered'
        )
      }
      deployBot?.(env, sh)
    }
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
