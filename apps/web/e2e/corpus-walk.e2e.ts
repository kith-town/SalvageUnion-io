import type { Page } from '@playwright/test'
import { DASH_TREE_SELECTORS, findAbilityTrees, findDashTrees } from './_abilityTrees'
import { findChipStrips } from './_chipStrips'
import type { DesignView } from './_designRoutes'
import { visitDesignViews } from './_designRoutes'
import type { CorpusHold } from './_designTable'
import { corpusVisits } from './_designTable'
import { findFrames } from './_entityFrames'
import { findFillGrid } from './_fillGrid'
import type { Finding, Placed } from './_findings'
import { place } from './_findings'
import { findNesting } from './_nestingDepth'
import { findRhythm } from './_pageRhythm'
import { findPageWhole } from './_pageWhole'
import { holdPending } from './_pendingRules'
import { findSearchWidths } from './_searchWidth'
import { findSiblingHeights, findTabSizes } from './_siblingHeights'
import { findTokenCutouts, TOKEN_CUTOUT_SELECTORS } from './_tokenCutout'
import { expect, test } from './fixtures'

/**
 * Every layout gate over the signed-out reference corpus (`REFERENCE_CORPUS`,
 * `_designTable.ts`), in one walk: opening a page takes far longer than
 * reading it, so each page opens once at each width some gate reads, and every
 * gate that reads it there scans it. `design-walk.e2e.ts` does the same for
 * the signed-in contexts.
 *
 * The walk is dealt into `PARTS` tests, which run side by side and which CI
 * shares between its runners. Each gate is held in a step of its own, soft, so
 * a failure names the gate, the page and the width, and every gate is checked.
 * There is no allowlist: every finding fails, bar a pending rule's
 * (`_pendingRules.ts`), which the report shows. A scan that throws is a
 * finding of its gate's.
 */

type Gate = CorpusHold & {
  gate: string
  find: (page: Page, view: DesignView) => Promise<Finding[]>
  /** Every view must draw one of these, so the gate never passes by reading nothing. */
  draws?: string
}

/**
 * An entity's, a pattern's or a guide's Page, where an entity one level deep
 * is a Compact drawn open (N8): not an index, a table, the Training Bay or a sheet.
 */
const ONE_DEEP = /^\/(?!build\/|roll-tables\/)[a-z-]+\/[a-z0-9-]+\/(?:pattern\/[a-z0-9-]+\/)?$/

const GATES: readonly Gate[] = [
  {
    /**
     * The chip-strip law (ruleset §4.7, `_chipStrips.ts`), also at a mid
     * desktop (1024: a class page's Training cards three across beside the
     * art) and a narrow band (680: chips beside the title in rows).
     */
    gate: 'chip-strips',
    widths: ['page', 1024, 680, 'phone'],
    find: findChipStrips
  },
  {
    /**
     * Hard rule R68, a grid of items fills its rows (`_fillGrid.ts`), also at
     * one width between, where a Page's lists hold another count a row.
     */
    gate: 'fill-grid',
    widths: ['phone', 900, 'page'],
    find: findFillGrid
  },
  {
    /**
     * The nesting law (ruleset §5, N1–N8; EDL E6, `_nestingDepth.ts`), every
     * entity frame's colour (`_entityFrames.ts`, R38, R42), and the page whole
     * (`_pageWhole.ts`, R43, R44): no fold in its content, no sideways scroll.
     */
    gate: 'nesting-depth',
    find: async (page, { path }) => [
      ...(await findNesting(page, { oneDeep: ONE_DEEP.test(path) })),
      ...(await findFrames(page)),
      ...(await findPageWhole(page))
    ]
  },
  {
    /** The sibling-height law (ruleset §4.7, `_siblingHeights.ts`): one line of controls, one height. */
    gate: 'sibling-heights',
    find: async page => [...(await findSiblingHeights(page)), ...(await findTabSizes(page))]
  },
  {
    /**
     * Hard rule R17, a Page has one rhythm (ruleset §1.7, §1.3, §7.1,
     * `_pageRhythm.ts`). The app's Page is `page-rhythm.e2e.ts`'s.
     */
    gate: 'page-rhythm',
    trait: 'rhythm',
    draws: '.su-halves--spans > .su-halves__page .su-entity-page',
    find: findRhythm
  },
  {
    /**
     * Every Mini wears the cut-out head (R45, `_tokenCutout.ts`). A contentful
     * Mini's tab (N3) is the paper, opening into its body's with no rule between.
     */
    gate: 'token-cutout, contentful',
    trait: 'contentful-mini',
    draws: TOKEN_CUTOUT_SELECTORS.contentful,
    find: findTokenCutouts
  },
  {
    /** A header-only Mini's tab is its ground, on the pill's foot. */
    gate: 'token-cutout, header-only',
    trait: 'header-mini',
    draws: `${TOKEN_CUTOUT_SELECTORS.token}:not([data-contentful])`,
    find: findTokenCutouts
  },
  {
    /**
     * Ability trees keep their layout (`_abilityTrees.ts`): each tree its own
     * column, its tiers at their own heights, never more than three across.
     */
    gate: 'ability-trees',
    trait: 'ability-trees',
    widths: ['page', 1024, 'phone'],
    draws: '.su-ability-track',
    find: findAbilityTrees
  },
  {
    /** Every Starter pilot's dashboard lists its class's trees whole, one track each. */
    gate: 'dash-trees',
    trait: 'dash-trees',
    widths: ['page', 1024, 'phone'],
    draws: DASH_TREE_SELECTORS.tree,
    find: findDashTrees
  },
  {
    /**
     * A search field spans its line on a phone (`_searchWidth.ts`): R0's and a
     * wide one. The header's search is `search-width.e2e.ts`'s.
     */
    gate: 'search-width',
    trait: 'search',
    widths: ['phone', 600],
    draws: '.su-search-field:visible',
    find: findSearchWidths
  }
]

/** Enough that no part outlasts the longest other spec. */
const PARTS = 10

/** What `gate` finds on `view`, as the page stands. */
async function read(page: Page, gate: Gate, view: DesignView): Promise<Placed[]> {
  try {
    if (gate.draws) {
      const drawn = page.locator(gate.draws).filter({ visible: true }).first()
      await expect(drawn, `draws ${gate.draws}`).toBeVisible()
    }
    return place(view.where, await gate.find(page, view))
  } catch (error) {
    const [first] = (error instanceof Error ? error.message : String(error)).split('\n')
    return [{ rule: 'scan', line: `${view.where}: threw ${first}` }]
  }
}

test.use({ account: 'anonymous' })
test.describe.configure({ retries: 0 })

const visits = corpusVisits(GATES)

for (let part = 0; part < PARTS; part++) {
  test(`the reference corpus, part ${part + 1} of ${PARTS}: every layout gate`, {
    tag: '@pr'
  }, async ({ page }) => {
    test.setTimeout(5 * 60_000)
    const found = new Map<Gate, Placed[]>(GATES.map(gate => [gate, []]))
    // Dealt round, so each part has its share of the slow pages, which stand together.
    for (const { route, views } of visits.filter((_, i) => i % PARTS === part)) {
      for (const [width, gates] of views) {
        await visitDesignViews(
          page,
          async view => {
            for (const gate of gates) found.get(gate)?.push(...(await read(page, gate, view)))
          },
          { routes: [route], widths: [width] }
        )
      }
    }
    for (const [gate, findings] of found) {
      await test.step(gate.gate, () => {
        const lines = holdPending(gate.gate, findings).map(f => f.line)
        expect.soft(lines, gate.gate).toEqual([])
      })
    }
  })
}
