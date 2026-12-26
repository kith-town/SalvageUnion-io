import type { KnipConfig } from 'knip'

/**
 * Two runs of one config: `knip` counts tests as users, and `knip --production`
 * finds what only its own tests still use. A pattern's `!` puts it in both runs;
 * one that starts with `!` leaves files out of the production run.
 */
export default ({ production = false }: { production?: boolean }): KnipConfig => ({
  includeEntryExports: true,
  // A helper that is exported only for its test is fine while its own file uses it.
  ignoreExportsUsedInFile: production,
  // A redundant entry, stale ignore or needless workspace setting fails too.
  treatConfigHintsAsErrors: true,
  // The only exemptions: docs/ARCHITECTURE.md#dead-code.
  // --treat-tag-hints-as-errors does not catch a stale tag; don't add it as a guard.
  tags: ['-public', '-knipignore', ...(production ? ['-testOnly'] : [])],
  // `bun check` in the apps' typecheck scripts is Bun's own type checker, which knip reads as a binary.
  ignoreBinaries: ['check'],
  // Records and schemas a test checks the data against, and the tests' own fixtures.
  ...(production
    ? {
        ignoreIssues: {
          'packages/salvageunion-reference/lib/{testing,dataRulings}.ts': ['exports'],
          'packages/salvageunion-reference/lib/schemas/{entities,objects}.ts': ['exports']
        }
      }
    : {}),
  workspaces: {
    // The root's only code is the check registry, read by `kithtown gates`.
    '.': {
      entry: ['gates.config.ts!'],
      ...(production ? { 'includeEntryExports': false } : {})
    },
    tools: {
      // Every top-level script is run directly (`bun tools/<name>.ts`), by a
      // root script, the check registry or a workflow; review-deck/ by hand.
      entry: ['*.ts!', 'review-deck/*.ts!'],
      project: ['**/*.ts!', '!**/__tests__/**!']
    },
    'packages/salvageunion-reference': {
      // `lib/dataRulings.ts` is a record its test checks the data against.
      entry: ['tools/**/*.ts!', ...(production ? ['lib/dataRulings.ts!'] : [])],
      project: ['lib/**/*.ts!', 'tools/**/*.ts!', '!**/__tests__/**!']
    },
    'packages/gates': {
      project: ['**/*.ts!', '!**/__tests__/**!']
    },
    'packages/game-domain': {
      // No `entry`: knip derives the subpaths from the manifest's `exports`
      // wildcard; listing them again is reported as a redundant pattern.
      project: ['src/**/*.ts!', '!**/__tests__/**!']
    },
    'apps/web': {
      // Astro routes `astro/pages/` from `srcDir: './astro'`, which knip's astro
      // plugin does not read, so the pages are named here.
      entry: [
        // build/dev/preview are matched by knip's own bin/script detection from
        // package.json, so they are deliberately not listed here.
        // The build. A production run skips the config files its plugins know,
        // so there this one is an entry and not the Astro plugin's (`astro`, below).
        ...(production
          ? ['astro.config.ts!', 'astro/build/checkPageExamples.ts!', 'astro/build/genNavCatalog.ts!']
          : []),
        'astro/pages/**/*.{astro,ts}!',
        // Imported by `astro/layouts/Page.astro`'s `<script>`, which knip does not parse.
        'src/runtime/islands.client.ts!',
        // Astro's client directives, registered by path (`astro/build/islandDirectives.ts`).
        'src/runtime/directives/*.ts!',
        'src/routes/**/*.tsx!',
        // The app's entry: its shell (`src/shell/shell.ts`) is rendered, not a file knip reads.
        'src/main.tsx!',
        // The Worker, which cloudflare.config.ts names by path.
        'src/worker/index.ts!',
        // The Playwright specs.
        'e2e/**/*.e2e.ts!'
      ],
      project: [
        'src/**/*.{ts,tsx}!',
        'astro/**/*.{ts,tsx,astro}!',
        'test/**/*.ts',
        'e2e/**/*.ts!',
        '!**/__tests__/**!'
      ],
      // Off: astro.config.ts loads the app's own TSX through Vite's module
      // runner, which knip's loader cannot parse; its entries are listed above.
      vite: false,
      ...(production ? { astro: { config: [] }, includeEntryExports: false } : {}),
      // Imported only by CSS (`src/styles/base.css`), which knip does not read;
      // `cloudflare` is workerd's built-in `cloudflare:workers`, no package.
      ignoreDependencies: [
        '@fontsource/barlow',
        '@fontsource/barlow-semi-condensed',
        '@fontsource/caveat',
        'cloudflare'
      ],
      // The router plugin's default is `src/routeTree.gen.ts`; the app's is a level down.
      'tanstack-router': {
        entry: ['src/routeTree.gen.ts!']
      }
    },
    'apps/discord-bot': {
      includeEntryExports: !production,
      // cloudflare.config.ts names the Worker by path, which knip does not read.
      // `src/deploy-commands.ts` comes from the package.json scripts.
      entry: [
        'src/worker/index.ts!',
        '*.config.ts!',
        ...(production ? ['src/deploy-commands.ts!', 'src/gen-*.ts!'] : [])
      ],
      project: ['src/**/*.ts!', '!**/__tests__/**!'],
      // workerd's built-in `cloudflare:workers` (the relay's entrypoint), no package.
      ignoreDependencies: ['cloudflare']
    }
  }
})
