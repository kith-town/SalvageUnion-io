import type { ConfigContext } from 'cf/config'
import { bindings, defineConfig, exports, triggers } from 'cf/config'
import { FEEDBACK_TO } from 'game-domain/feedbackAddress'

/**
 * salvageunion.io on Workers Static Assets (ADR-033): the one Worker for the whole app, `su-srd`,
 * and, with `--mode staging`, `su-srd-staging` (staging.salvageunion.io,
 * docs/ARCHITECTURE.md#staging), where every green main lands first. One shape for both, so a new
 * binding reaches both; `PRODUCTION` and `STAGING` hold only what differs. The Astro build reads
 * this and writes what `cf deploy --prebuilt` ships, in GitHub Actions, not Workers Builds
 * (ADR-033 §4).
 *
 * The script runs only for a miss and for the paths in `runWorkerFirst`; every header on a real
 * file is public/_headers.
 */

type Target = {
  readonly name: string
  readonly env: 'production' | 'staging'
  readonly workersDev: boolean
  readonly domains: string[]
  readonly database: { readonly name: string; readonly id: string }
  readonly photos: string
  readonly archive: string
  readonly bot: string
  readonly kith: string
  /** Any integers unique on the account. */
  readonly rateLimits: { readonly errors: string; readonly cards: string }
  /** Secrets read from apps/web/.dev.vars. On a deployed Worker they are set by hand, never here. */
  readonly localSecrets?: readonly string[]
}

/** The shared databases, which tools/workers-builds.ts migrates by id. */
export const DATABASE = {
  production: { name: 'su-shared', id: '10bc74c2-6953-42f3-875b-71dd62f54856' },
  staging: { name: 'su-shared-staging', id: '22c65062-40d5-4af8-9c81-c3ab6a6132e1' }
} as const

const PRODUCTION: Target = {
  name: 'su-srd',
  env: 'production',
  // The smoke list probes su-srd on workers.dev to tell a broken route from a broken deploy
  // (tools/smoke-production.sh).
  workersDev: true,
  // `www` is attached so the zone's Redirect Rule can act on it; the redirect
  // cannot live in `_redirects` (ADR-033, "Configuration outside the repo").
  // intheunionnow.com, the app's old host, is attached for the same reason:
  // its zone's Redirect Rule 301s every path to salvageunion.io/build.
  domains: ['salvageunion.io', 'www.salvageunion.io', 'intheunionnow.com', 'www.intheunionnow.com'],
  database: DATABASE.production,
  photos: 'su-photos',
  archive: 'su-archive',
  bot: 'su-discord-bot',
  kith: 'kith',
  rateLimits: { errors: '1002', cards: '1001' }
}

// Storage of its own and the staging Kith.town and bot, never a live one.
const STAGING: Target = {
  name: 'su-srd-staging',
  env: 'staging',
  workersDev: false,
  domains: ['staging.salvageunion.io'],
  database: DATABASE.staging,
  photos: 'su-photos-staging',
  archive: 'su-archive-staging',
  bot: 'su-discord-bot-staging',
  kith: 'kith-staging',
  rateLimits: { errors: '2002', cards: '2001' }
}

// This computer: `astro dev`, or a build with the test sign-in (.github/actions/test-build). Its
// name is the live Worker's, which the bot's and Kith's local Workers bind; a deploy of it stops
// at TEST_AUTH, a secret no deployed Worker has.
const LOCAL: Target = {
  ...PRODUCTION,
  localSecrets: [
    'TEST_AUTH',
    'DISCORD_CLIENT_ID',
    'DISCORD_CLIENT_SECRET',
    'CF_ACCOUNT_ID',
    'BROWSER_RENDERING_TOKEN',
    'ADMIN_DISCORD_IDS'
  ]
}

/** What a mode builds. A mistyped one throws: falling through would ship it to production. */
function targetOf(mode: string | undefined): Target {
  switch (mode) {
    case 'staging':
      return STAGING
    case 'development':
      return LOCAL
    case 'production':
    case 'test': // vitest.config.ts
    case undefined:
      return PRODUCTION
    default:
      throw new Error(`cloudflare.config.ts: '${mode}' is no mode of ours (production, staging)`)
  }
}

export default defineConfig((ctx: ConfigContext) => {
  const target = targetOf(ctx.mode)
  return {
    worker: {
      name: target.name,
      entrypoint: 'src/worker/index.ts',
      // At or below the workerd that cf (package.json) bundles.
      compatibilityDate: '2026-07-13',
      workersDev: target.workersDev,
      domains: target.domains,

      assets: {
        // A miss runs the Worker, which answers 404.html (or a bare 404 under
        // `/assets/`) with `no-store`. Not `404-page`: Static Assets applies
        // `_headers` to that response by path, so a missing chunk's 404 took the
        // `/assets/*` rule's year of `immutable`. Not SPA mode either: the reference site is
        // pre-rendered, so a miss is genuinely a miss.
        notFoundHandling: 'none',
        // `/build`, `/campaigns` and below (and `/play` and `/games`, retired, for their 301s): the app, whose Worker reads every answer
        // (src/worker/app.ts, `RUN_WORKER_FIRST`, which the routing test holds
        // equal). A positive list only: a negative pattern sends its matches
        // straight to the assets, and `true` would run the script for every SRD
        // page.
        runWorkerFirst: [
          '/build',
          '/build/*',
          '/campaigns',
          '/campaigns/*',
          '/account',
          '/account/*',
          '/feedback',
          '/feedback/*',
          '/play',
          '/play/*',
          '/games',
          '/games/*'
        ]
      },

      // Traces: a span per binding call and outbound fetch (D1, R2, Images,
      // Browser Rendering), in the dashboard next to the logs. Issues is the error
      // tracker: it groups uncaught exceptions, 5xx answers and `console.error`
      // (`reportError`, `src/worker/errorReports.ts`) into issues, alerted on by the
      // dashboard's Issues automations. The `workers` gate (gates.config.ts) requires all three.
      observability: { enabled: true, traces: { enabled: true }, issues: { enabled: true } },

      // The daily usage snapshot, the hourly feedback sweep and the nightly room
      // backup, and clearing the rooms from before the move to account ids, which does nothing
      // until asked (src/worker/crons.ts, which names each schedule).
      triggers: [
        triggers.scheduled({ schedule: '23 * * * *' }),
        triggers.scheduled({ schedule: '43 4 * * *' })
      ],

      // Secrets are set on the Workers by hand and a deploy keeps them. All are OPTIONAL:
      //
      // - CF_ACCOUNT_ID and BROWSER_RENDERING_TOKEN (a token with Browser
      //   Rendering edit permission). With both, a shared thing's link preview
      //   carries its rendered card (apps/web/src/worker/linkPreview.ts);
      //   without them it unfurls as text.
      // - DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET, the Discord application's
      //   OAuth client (its redirect: <origin>/auth/callback). Without them
      //   /auth/sign-in answers 503 and nobody signs in (src/worker/auth/).
      //   TEST_AUTH=true belongs only in a test build's `.dev.vars`.
      // - ADMIN_DISCORD_IDS, the site admins' Discord ids, comma-separated.
      //   Without it nobody can moderate Homebrew (src/worker/sharedRoutes.ts).
      env: {
        ...Object.fromEntries((target.localSecrets ?? []).map(name => [name, bindings.secret()])),
        ASSETS: bindings.assets(),
        // The shared database (D1), what crosses rooms: public sheets,
        // Homebrew, Games, memberships and invites (src/worker/shared/). Its tables
        // are migrations/*.sql, applied by the deploy before the Worker ships;
        // sign-in's accounts and sessions make theirs on first use
        // (src/worker/auth/store.ts).
        SHARED: bindings.d1(target.database),
        // Entity photos (src/worker/photos.ts).
        PHOTOS: bindings.r2({ name: target.photos }),
        // The private bucket the nightly room backups go to (src/worker/shared/backups.ts).
        ARCHIVE: bindings.r2({ name: target.archive }),
        // Cloudflare Email Sending (salvageunion.io is onboarded): feedback notes, to
        // feedback@salvageunion.io (src/worker/crons.ts). SITE_ENV marks staging's.
        EMAIL: bindings.sendEmail({ allowedSenderAddresses: [FEEDBACK_TO] }),
        SITE_ENV: bindings.text(target.env),
        // The Discord bot's relay, which posts a Play roll or a Stop Sign to a bound channel
        // (src/worker/shared/gameCalls.ts, stopSign.ts). The bot must ship its
        // `Relay` before this binding deploys.
        BOT: bindings.worker({ worker: target.bot, exportName: 'Relay' }),
        // Kith's gateway (ADR-070): the Kith table a Game is linked to, read as whoever is
        // looking, and a player's answer to its next session. Kith names this site (`props.site`)
        // in its allowlist. Unbound, a Game plays on without Kith.
        KITH: bindings.worker({
          worker: target.kith,
          exportName: 'KithGateway',
          props: { site: 'salvageunion' }
        }),
        // Caps browser error reports (POST /__errors) per address.
        ERROR_REPORT_LIMIT: bindings.rateLimit({
          namespace: target.rateLimits.errors,
          simple: { limit: 30, period: 60 }
        }),
        // Caps fresh link-preview renders (Browser Rendering time) per Cloudflare location.
        OG_RENDER_LIMIT: bindings.rateLimit({
          namespace: target.rateLimits.cards,
          simple: { limit: 30, period: 60 }
        })
      },

      // The rooms (ADR-064, src/worker/rooms.ts), SQLite Durable Objects reached
      // through `exports` from `cloudflare:workers`, so no Durable Object binding is needed. A
      // class is retired with a `deleted` tombstone, which drops its data: never without Jrvs's go.
      exports: {
        AccountRoom: exports.durableObject({ storage: 'sqlite' }),
        GameRoom: exports.durableObject({ storage: 'sqlite' })
      }
    }
  }
})
