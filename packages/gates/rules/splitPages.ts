/**
 * Every page in the split view — the `split-pages` rule set of
 * `tools/check-rule-sets.ts` (Jrvs, 2026-12-23: every page of every site in the
 * family wears it, held by the layouts where they can hold it).
 *
 * The frames own the page's one `<main>`: an app page is a `SplitPage`
 * (`apps/web/src/components/containers/SplitPage.tsx`) or a unit's `LiveSheet`
 * with its `pages`, a static page of the Reference a `SplitFrame`.
 *
 * - `page-main`: a `<main>` or a bare `<FullPageShell>` only in `OWN_MAIN`,
 *   each with its reason. An entry that draws neither any more is a finding
 *   too, so the list only shortens.
 * - `page-frame`: every route of the app and every `*.page.tsx` of the
 *   Reference is in `PAGES`, with the files that draw its frame (one per face
 *   it has), and each of those opens one; or with the reason it has none. The
 *   list is written by hand: that a page still renders what it names is for its
 *   own tests, and for knip once nothing does. A file with several faces passes
 *   when one opens a frame; `page-main` catches one that draws its own.
 *
 * Both `zero`, read from the AST, so a comment may name what it bans.
 */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseSync } from 'oxc-parser'
import type { Finding, Rule, RuleSet } from '../lib/ruleEngine'
import { listFiles } from '../lib/ruleEngine'
import { assertScanFloor } from '../lib/scanFloor'

const HERE = 'packages/gates/rules/splitPages.ts'
const SRC = 'apps/web/src'

/** Who may draw a `<main>` or a `<FullPageShell>`, and why (paths under `apps/web/src`). */
const OWN_MAIN: Readonly<Record<string, string>> = {
  'components/containers/SplitPage.tsx': 'the split page itself',
  'components/shared/LoadingBand.tsx': 'a split page still loading',
  'build/sheet/LiveSheet.tsx': 'the sheet itself, split by its `pages`',
  'build/sheet/SheetSkeleton.tsx': 'a split sheet still loading',
  'reference/layouts/BaseLayout.tsx': 'the Reference’s shell, around a `SplitFrame`',
  'build/mech/Pattern/PublicPattern.tsx': 'around a `SplitFrame`',
  'components/shared/RouteFallbacks.tsx': 'the shell of a wait and of an error',
  'components/shared/RouteErrors.tsx': 'an error, which may be the frame’s own',
  'play/PlayFrame.tsx': 'Play fills the window with its own panes',
  'build/account/AccountHandoff.tsx': 'a wait between two sites'
}

const SHEETS = [
  'build/sheet/PilotLiveSheet.tsx',
  'build/sheet/MechLiveSheet.tsx',
  'build/sheet/CrawlerLiveSheet.tsx'
]
const COMPANION = ['build/dash/CompanionSheet.tsx']
const WIZARD = [
  'build/account/SignInToBuild.tsx',
  'build/wizard/CreateModeChooser.tsx',
  'build/wizard/DraftGate.tsx',
  'build/wizard/PatternStart.tsx',
  'build/wizard/WizShell.tsx'
]
const DOC = ['reference/DocPage.tsx']

/** Every page: the files that draw its frame, or why it has none (paths under `apps/web/src`). */
const PAGES: Readonly<Record<string, readonly string[] | string>> = {
  'routes/index.tsx': ['build/roster/FrontDoor.tsx', 'build/shelves/Shelves.tsx'],
  'routes/account.tsx': ['build/account/AccountScreen.tsx'],
  'routes/admin/homebrew.tsx': ['build/homebrew/HomebrewModerationScreen.tsx'],
  'routes/admin/metrics.tsx': ['build/account/MetricsScreen.tsx'],
  'routes/campaigns/index.tsx': ['play/PlayLanding.tsx'],
  'routes/campaigns/$gameId.tsx': ['play/games/GameHub.tsx', 'play/PlayRefusal.tsx'],
  'routes/campaigns/$gameId_/prep.tsx': ['play/games/prep/GamePrep.tsx'],
  'routes/campaigns/$gameId_/mediate.tsx': 'Play fills the window with its own panes',
  'routes/campaigns/invite/$token.tsx': ['play/games/InviteScreen.tsx'],
  'routes/crawlers/$id.tsx': SHEETS,
  'routes/crawlers/new.tsx': WIZARD,
  'routes/encounters/$id.tsx': ['build/prep/EncounterPage.tsx'],
  'routes/encounters/add.tsx': ['build/prep/AddToEncounterPage.tsx'],
  'routes/feedback.tsx': ['build/account/FeedbackScreen.tsx'],
  'routes/mechs/$id.tsx': SHEETS,
  'routes/mechs/$id_/companions.$partnerId.tsx': COMPANION,
  'routes/mechs/new.tsx': WIZARD,
  'routes/npcs/$id.tsx': ['build/npc/NpcSheet.tsx'],
  'routes/npcs/$id_/design.tsx': ['build/npc/NpcRedesignPage.tsx'],
  'routes/npcs/new.tsx': [...WIZARD, 'build/npc/CrewBoard.tsx'],
  'routes/og/$kind/$id.tsx': 'a link preview’s picture, not a page',
  'routes/og/private.tsx': 'a link preview’s picture, not a page',
  'routes/p/$kind/$appId.tsx': [
    ...SHEETS,
    'build/npc/NpcSheet.tsx',
    'build/mech/Pattern/PublicPattern.tsx'
  ],
  'routes/patterns/index.tsx': ['routes/patterns/index.tsx'],
  'routes/pilots/$id.tsx': SHEETS,
  'routes/pilots/$id_/companions.$partnerId.tsx': COMPANION,
  'routes/pilots/$id_/play.tsx': 'Play fills the window with its own panes',
  'routes/pilots/new.tsx': WIZARD,
  'routes/s/$id.tsx': ['components/shared/RouteFallbacks.tsx'],
  'routes/settings.tsx': 'only a redirect',
  'routes/sign-in.tsx': 'a wait between two sites',
  'routes/sign-out.tsx': 'a wait between two sites',
  'routes/starter/$kind/$id.tsx': SHEETS,
  'routes/starter/index.tsx': ['build/starterSet/StarterSetRoster.tsx'],
  'reference/pages/404.page.tsx': ['components/NotFound.tsx'],
  'reference/pages/[schemaId]/[itemId].page.tsx': ['reference/EntityPageFrame.tsx'],
  'reference/pages/[schemaId]/[itemId]/pattern/[patternId].page.tsx': [
    'reference/EntityPageFrame.tsx'
  ],
  'reference/pages/[schemaId]/index.page.tsx': ['components/islands/ListingFrame.tsx'],
  'reference/pages/about.page.tsx': DOC,
  'reference/pages/api.page.tsx': DOC,
  'reference/pages/bot/privacy.page.tsx': DOC,
  'reference/pages/bot/terms.page.tsx': DOC,
  'reference/pages/changelog.page.tsx': DOC,
  'reference/pages/chapter.page.tsx': ['reference/pages/chapter.page.tsx'],
  'reference/pages/discord.page.tsx': DOC,
  'reference/pages/homebrew.page.tsx': DOC,
  'reference/pages/how-to-use/[topic].page.tsx': DOC,
  'reference/pages/how-to-use/index.page.tsx': DOC,
  'reference/pages/index.page.tsx': 'the front page: its own opening',
  'reference/pages/offline.page.tsx': ['components/Offline.tsx'],
  'reference/pages/og-card.page.tsx': 'a link preview’s picture, not a page',
  'reference/pages/privacy.page.tsx': DOC,
  'reference/pages/reference.page.tsx': ['reference/pages/reference.page.tsx'],
  'reference/pages/search.page.tsx': DOC,
  'reference/pages/sign-in-unavailable.page.tsx': ['components/SignInUnavailable.tsx'],
  'reference/pages/sign-in.page.tsx': ['reference/pages/sign-in.page.tsx'],
  'reference/pages/starter.page.tsx': ['reference/pages/starter.page.tsx']
}

type Node = { type?: unknown; start?: number; [k: string]: unknown }
const isNode = (v: unknown): v is Node => !!v && typeof v === 'object' && !Array.isArray(v)

function* nodes(v: unknown): Generator<Node> {
  if (Array.isArray(v)) {
    for (const x of v) yield* nodes(x)
    return
  }
  if (!isNode(v)) return
  yield v
  for (const [k, x] of Object.entries(v)) if (k !== 'parent') yield* nodes(x)
}

const nameOf = (v: unknown): unknown => (isNode(v) ? v.name : undefined)

/** `const Root = embed ? 'div' : 'main'`: a component that may be a `<main>`. */
const mayBeMain = (n: Node): boolean =>
  n.type === 'VariableDeclarator' &&
  /^[A-Z][a-z]/.test(String(nameOf(n.id))) &&
  isNode(n.init) &&
  !/Function|JSX|CallExpression/.test(String(n.init.type)) &&
  [...nodes(n.init)].some(x => x.value === 'main')

const drawsMain = (n: Node): string | undefined => {
  if (mayBeMain(n)) return 'main'
  if (n.type === 'CallExpression' && Array.isArray(n.arguments)) {
    // `createElement('main', …)`
    const [made] = n.arguments
    if (!isNode(made) || made.value !== 'main') return undefined
    const callee =
      isNode(n.callee) && n.callee.type === 'MemberExpression' ? n.callee.property : n.callee
    return nameOf(callee) === 'createElement' ? 'main' : undefined
  }
  const name = n.type === 'JSXOpeningElement' ? nameOf(n.name) : undefined
  return name === 'main' || name === 'FullPageShell' ? name : undefined
}

/** A `SplitPage`, a `SplitFrame`, or a sheet given its `pages`. */
const isFrame = (n: Node): boolean => {
  if (n.type !== 'JSXOpeningElement') return false
  const name = nameOf(n.name)
  if (name === 'SplitPage' || name === 'SplitFrame') return true
  return (
    name === 'LiveSheet' &&
    Array.isArray(n.attributes) &&
    n.attributes.some(a => isNode(a) && nameOf(a.name) === 'pages')
  )
}

const isTest = (rel: string) => rel.includes('/__tests__/') || /\.test\.tsx?$/.test(rel)

export function mainFindings(
  root: string,
  own: Readonly<Record<string, string>> = OWN_MAIN
): Finding[] {
  const findings: Finding[] = []
  const drawing = new Set<string>()
  for (const file of listFiles(root, [SRC], ['tsx'])) {
    if (isTest(file)) continue
    const source = readFileSync(join(root, file), 'utf8')
    if (!/<(?:main|FullPageShell)\b|['"]main['"]/.test(source)) continue
    const rel = file.slice(SRC.length + 1)
    for (const n of nodes(parseSync(file, source).program)) {
      const name = drawsMain(n)
      if (name === undefined) continue
      drawing.add(rel)
      const line = source.slice(0, n.start ?? 0).split('\n').length
      if (!(rel in own)) findings.push({ file, line, detail: `<${name}> outside the frames` })
    }
  }
  for (const rel of Object.keys(own)) {
    if (drawing.has(rel)) continue
    const detail = `OWN_MAIN lists ${rel}, which draws no <main> of its own: take it out`
    findings.push({ file: HERE, line: 1, detail })
  }
  return findings
}

/** Every page there is: the app's routes and the Reference's page modules. */
const pageFiles = (root: string): string[] =>
  [
    ...listFiles(root, [`${SRC}/routes`], ['tsx']),
    ...listFiles(root, [`${SRC}/reference/pages`], ['page.tsx'])
  ].filter(file => !isTest(file) && !file.endsWith('/__root.tsx'))

export function frameFindings(
  root: string,
  pages: Readonly<Record<string, readonly string[] | string>> = PAGES
): Finding[] {
  const files = new Set(pageFiles(root))
  const framed = new Set(Object.values(pages).flatMap(at => (typeof at === 'string' ? [] : at)))
  const opens = (file: string): boolean =>
    existsSync(join(root, file)) &&
    [...nodes(parseSync(file, readFileSync(join(root, file), 'utf8')).program)].some(isFrame)
  return [
    ...[...files]
      .filter(file => !(file.slice(SRC.length + 1) in pages))
      .map(file => ({ file, line: 1, detail: 'a page PAGES does not list' })),
    ...[...framed]
      .map(rel => `${SRC}/${rel}`)
      .filter(file => !opens(file))
      .map(file => ({ file, line: 1, detail: 'PAGES lists it as a page’s frame; it opens none' })),
    ...Object.keys(pages)
      .filter(rel => !files.has(`${SRC}/${rel}`))
      .map(rel => ({ file: HERE, line: 1, detail: `PAGES lists ${rel}, which is gone` }))
  ]
}

const RULES: readonly Rule[] = [
  {
    id: 'page-main',
    rule: 'Every page is in the split view: its frame draws the one <main>',
    fix: 'make the page a `SplitPage` (`components/containers/SplitPage.tsx`): what it is of in `side`, the page beside it',
    mode: 'zero'
  },
  {
    id: 'page-frame',
    rule: 'Every route and every page of the Reference opens the split view',
    fix: 'in the app, make the page a `SplitPage`, or give its `LiveSheet` its `pages`; in the Reference, wrap it in a `SplitFrame` or a frame built on it (`DocPage`, `ListingFrame`, `EntityPageFrame`); then name that file in `PAGES`',
    mode: 'zero'
  }
]

export const splitPages: RuleSet = {
  id: 'split-pages',
  label: 'Every page in the split view',
  rules: RULES,
  preflight: root =>
    assertScanFloor('split-pages (routes and page modules)', pageFiles(root).length, 45),
  scan: root => ({ 'page-main': mainFindings(root), 'page-frame': frameFindings(root) }),
  exemptionsLive: `${HERE} (OWN_MAIN, PAGES)`
}
