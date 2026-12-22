/**
 * The site Worker in dev: the Cloudflare adapter runs it in workerd inside
 * `astro dev`, its rooms and shared database local. This turns the test
 * sign-in on (`TEST_AUTH`, passed in with the process's environment) and
 * applies the shared database's migrations before the server starts. State
 * persists in `.cloudflare/state/`, or `DEV_ROOMS_STATE` (`bun run dev:backend`).
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AstroIntegration } from 'astro'
import { DATABASE } from '../../cloudflare.config'

const APP_DIR = fileURLToPath(new URL('../..', import.meta.url))

/** Where dev keeps the Worker's state, for the adapter (`persistState`) and cf alike. */
export const DEV_STATE = process.env.DEV_ROOMS_STATE ?? join(APP_DIR, '.cloudflare/state')

export function devWorker(): AstroIntegration {
  return {
    name: 'su:dev-worker',
    hooks: {
      'astro:config:setup': ({ command, logger }) => {
        if (command !== 'dev') return
        process.env.TEST_AUTH = 'true'
        // The Worker reads `.dev.vars` in place of the environment, never both.
        const devVars = join(APP_DIR, '.dev.vars')
        if (existsSync(devVars) && !/^\s*TEST_AUTH\s*=/m.test(readFileSync(devVars, 'utf8'))) {
          logger.warn('apps/web/.dev.vars has no TEST_AUTH=true, so the test sign-in is off')
        }
        spawnSync(
          'bunx',
          [
            'cf',
            'd1',
            'migrations',
            'apply',
            DATABASE.production.id,
            '--dir',
            'migrations',
            '--local',
            '--persist-to',
            DEV_STATE
          ],
          { cwd: APP_DIR, stdio: ['ignore', 'inherit', 'inherit'] }
        )
      }
    }
  }
}
