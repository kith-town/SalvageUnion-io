import type { ConfigContext } from 'cf/config'
import { bindings, defineConfig } from 'cf/config'

/**
 * The Discord bot's Workers: HTTP interactions (ADR-033 §1); the application's Interactions
 * Endpoint URL points at the live one's workers.dev address. With `--mode staging` it is staging's
 * bot (docs/ARCHITECTURE.md#staging), which only posts, to the one Staging channel through that
 * channel's webhook (src/worker/relay.ts): it holds no bot token, and Discord sends every command
 * to the live bot. The bundle's own settings are in wrangler.config.ts.
 */

type Target = {
  readonly name: string
  readonly workersDev: boolean
  /** The site's Worker this bot asks. */
  readonly site: string
  readonly usage: string
  /** The secret a deploy fails without; set by hand on the Worker. */
  readonly secret: string
}

const PRODUCTION: Target = {
  name: 'su-discord-bot',
  workersDev: true,
  site: 'su-srd',
  usage: 'su_discord_bot_usage',
  secret: 'DISCORD_TOKEN'
}

const STAGING: Target = {
  name: 'su-discord-bot-staging',
  workersDev: false,
  site: 'su-srd-staging',
  usage: 'su_discord_bot_staging_usage',
  secret: 'DISCORD_WEBHOOK_URL'
}

/** What a mode builds. A mistyped one throws: falling through would ship it to production. */
function targetOf(mode: string | undefined): Target {
  switch (mode) {
    case 'staging':
      return STAGING
    case 'production':
    case 'development':
    case undefined: // `cf dev`
      return PRODUCTION
    default:
      throw new Error(`cloudflare.config.ts: '${mode}' is no mode of ours (production, staging)`)
  }
}

/** Public: the application id is in every invite URL. The deploy registers its slash commands. */
export const DISCORD_APPLICATION_ID = '1442878052823470172'

export default defineConfig((ctx: ConfigContext) => {
  const target = targetOf(ctx.mode)
  return {
    worker: {
      name: target.name,
      entrypoint: 'src/worker/index.ts',
      workersDev: target.workersDev,
      // At or below the workerd that cf (package.json) bundles. No `nodejs_compat`: the
      // portable Discord packages run on workerd unaided, and the shim would hide a Node-only import.
      compatibilityDate: '2026-07-13',
      // Traces: a span per binding call and outbound fetch, in the dashboard next
      // to the logs. Issues is the error tracker: it groups uncaught exceptions, 5xx answers and `console.error`
      // (`reportError`, `src/reportError.ts`) into issues, alerted on by the
      // dashboard's Issues automations. The `workers` gate (gates.config.ts) requires all three.
      observability: { enabled: true, traces: { enabled: true }, issues: { enabled: true } },
      env: {
        [target.secret]: bindings.secret(),
        DISCORD_APPLICATION_ID: bindings.text(DISCORD_APPLICATION_ID),
        // Public too: it only verifies Discord's signatures.
        DISCORD_PUBLIC_KEY: bindings.text(
          '3cda4815a9676fee399a6475c5533f7d2375d1293af87993c5cd1f4e4f2c0200'
        ),
        // The site Worker's BotGateway (apps/web/src/worker/botGateway.ts): every
        // Game command's answer. The site reaches back through its own BOT binding
        // to this Worker's Relay (src/worker/relay.ts).
        SITE: bindings.worker({ worker: target.site, exportName: 'BotGateway' }),
        // Per-command usage, one data point per interaction (src/worker/index.ts),
        // queryable with SQL for months; Workers Logs keep the same line for days.
        // The dataset is created on the first write.
        USAGE: bindings.analyticsEngineDataset({ name: target.usage })
      }
    }
  }
})
