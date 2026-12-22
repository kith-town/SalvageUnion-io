/**
 * Island directives — the guard on the in-house island protocol.
 *
 * A page renders `<Island name=… client=… ssr=…>`, and the marker it emits and
 * the island it collects are the contract (see `astro/DESIGN.md`, "The island
 * protocol"). Every assertion below renders the real component and reads the
 * real marker, rather than
 * matching source text. The one exception is `Toaster`, an assertion about
 * ABSENCE that the module graph is the honest place to check — and even that is
 * backed by a rendered-markup check beside it.
 */

import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import type { RefEntity } from 'salvageunion-reference'
import { getModel } from 'salvageunion-reference'
import { islandParts } from '../../../../astro/lib/islandParts'
import { cardNeedsHydration } from '../../../lib/cardNeedsHydration'
import { EntityView } from '../../../reference/EntityView'
import { BaseLayout } from '../../../reference/layouts/BaseLayout'
import { schemaListingPage } from '../../../reference/pages/[schemaId]/index.page'
import { TopNavigation } from '../../../reference/TopNavigation'
import type { IslandName } from '../../../runtime/Island'
import { beginIslandCollection, endIslandCollection } from '../../../runtime/Island'

const appRoot = resolve(import.meta.dir, '../../../..')

/** One island as `Page.astro` renders it: its marker's stand-in is `inner`. */
type Placeholder = {
  name: string
  client: string
  props: Record<string, unknown>
  inner: string
}

/** The single island a render was expected to produce. */
function onlyIsland(islands: Placeholder[]): Placeholder {
  const [island] = islands
  if (islands.length !== 1 || !island) {
    throw new Error(`expected exactly 1 island, got ${islands.length}: ${islands.map(i => i.name)}`)
  }
  return island
}

/** Render inside a collection window, the way `astro/lib/document.tsx` does. */
function renderIslands(node: React.ReactNode): { markup: string; islands: Placeholder[] } {
  beginIslandCollection()
  let markup: string
  let collected: ReturnType<typeof endIslandCollection>
  try {
    markup = renderToStaticMarkup(node)
  } finally {
    collected = endIslandCollection()
  }
  const islands = islandParts(markup, collected).flatMap(part =>
    'island' in part
      ? [
          {
            name: part.island.name,
            client: part.island.client,
            props: part.island.props,
            inner: part.island.standIn
          }
        ]
      : []
  )
  return { markup, islands }
}

/**
 * The first entity whose card does / does not need a listener.
 *
 * Chosen by asking `cardNeedsHydration`, never by hardcoding an id: the whole
 * point of that function is that the answer is a property of the RENDERED card,
 * so a fixture pinned by id would go stale the moment the card's internals
 * changed — silently taking the branch it was meant to prove.
 */
function firstEntity(schemaId: string, needsHydration: boolean): RefEntity {
  const model = getModel(schemaId)
  if (!model) throw new Error(`no model for "${schemaId}"`)
  const match = model.all().find(item => cardNeedsHydration(item) === needsHydration)
  if (!match) {
    throw new Error(
      `no "${schemaId}" entity with cardNeedsHydration === ${needsHydration}; ` +
        'pick a schema that still has one rather than relaxing this test'
    )
  }
  return match
}

describe('hydration directives', () => {
  describe('the entity card is server-rendered unless it needs a listener', () => {
    // Most SRD entities are documents and render to HTML at build time with no
    // JS. Only cards that emit something needing a click handler keep the
    // island. Both halves of that are load-bearing: dropping the island for an
    // interactive card leaves a rendered-but-dead control, and server-rendering
    // a hydrating one would put `useGameData`'s hardcoded-false skeleton into
    // the HTML instead of the entity.
    it('EntityView branches on cardNeedsHydration', () => {
      // Same component, same schema, opposite answers -> opposite output.
      const rollTable = firstEntity('roll-tables', true)
      const staticEntity = firstEntity('keywords', false)

      const hydrating = renderIslands(<EntityView item={rollTable} schemaId="roll-tables" />)
      const inert = renderIslands(<EntityView item={staticEntity} schemaId="keywords" />)

      expect(hydrating.islands.map(i => i.name)).toEqual(['ReferenceEntityIsland'])
      expect(inert.islands).toEqual([])
    })

    it("a contentful Mini's overflow row needs no listener of the card's", () => {
      // The Hacker's ability Minis carry their body's overflow row: still a
      // document, the row filled by the page's one client entry.
      const hacker = getModel('classes')
        ?.all()
        .find(item => item.name === 'Hacker')
      if (!hacker) throw new Error('Hacker fixture missing')
      expect(renderToStaticMarkup(<EntityView item={hacker} schemaId="classes" />)).toContain(
        'data-chip-overflow'
      )
      expect(cardNeedsHydration(hacker)).toBe(false)
    })

    it('importing EntityView preloads the ORM', () => {
      // The eager `preload('all')` lives at module scope in `src/lib/gameData`,
      // and it is what makes the `cardNeedsHydration` probe and
      // `EntityCardStatic`'s lookups resolve synchronously during the build.
      // A fresh process is the only place this is observable — the test preload
      // has already loaded everything in THIS one.
      const probe = `
        await import('./src/reference/EntityView')
        const { SalvageUnionReference } = await import('salvageunion-reference')
        console.log(SalvageUnionReference.isLoaded('chassis') ? 'loaded' : 'not-loaded')
      `
      const result = Bun.spawnSync(['bun', '-e', probe], { cwd: appRoot })
      expect(result.stdout.toString().trim()).toBe('loaded')
    })

    it('the static path carries no island at all', () => {
      const { markup, islands } = renderIslands(
        <EntityView item={firstEntity('keywords', false)} schemaId="keywords" />
      )
      expect(islands).toEqual([])
      expect(markup).not.toContain('data-island')
    })

    it('the interactive path keeps client="visible", the static card its stand-in', () => {
      const item = firstEntity('roll-tables', true)
      const { markup, islands } = renderIslands(<EntityView item={item} schemaId="roll-tables" />)

      const island = onlyIsland(islands)
      expect(island.name).toBe('ReferenceEntityIsland')
      expect(island.client).toBe('visible')
      // The stand-in is the whole card, drawn as the island will draw it, so
      // crawlers and no-JS readers get it and the swap moves nothing.
      expect(island.inner).toContain(item.name)
      expect(markup).not.toContain('data-static-fallback')

      expect(Object.keys(island.props)).toEqual([
        'item',
        'pattern',
        'preloadSchemas',
        'pageRefs',
        'nameRefs',
        'sideLinks'
      ])
    })
  })

  describe('a listing waits for its reader', () => {
    it('SchemaViewerIsland on the schema listing page is client="interaction"', () => {
      const paths = schemaListingPage.getStaticPaths?.() ?? []
      const path = paths.find(p => p.params.schemaId === 'keywords')
      if (!path) throw new Error('no static path for /keywords')

      const pathname = '/keywords/'
      const result = schemaListingPage.page({
        params: path.params,
        props: path.props,
        url: new URL(pathname, 'https://salvageunion.io'),
        pathname,
        builtAssets: {}
      })

      const island = onlyIsland(renderIslands(result.children).islands)
      expect(island.name).toBe('SchemaViewerIsland')
      expect(island.client).toBe('interaction')
      // `ssr` is true here — the entity grid is this page's SEO content — so the
      // marker must NOT be empty.
      expect(island.inner.length).toBeGreaterThan(0)
    })
  })

  describe('the chrome islands wait for the reader', () => {
    it('the chrome islands in TopNavigation are server-rendered and client="interaction"', () => {
      const { islands } = renderIslands(<TopNavigation />)

      // The account islands are not reached for: they mount on idle, and only
      // while somebody is signed in (`lib/accountBar.ts`), over the place `AccountHold` keeps for them.
      const account = islands.filter(i => i.name.startsWith('Account'))
      expect(account.map(i => `${i.name}:${i.client}`)).toEqual([
        'AccountIsland:idle',
        'AccountAvatarIsland:idle'
      ])
      for (const island of account) expect(island.inner).toContain('su-account-hold')
      const chrome = islands.filter(i => !i.name.startsWith('Account'))
      expect(chrome.map(i => `${i.name}:${i.client}`)).toEqual([
        'SearchIsland:interaction',
        'MobileSearchIsland:interaction',
        'MobileNavIsland:interaction'
      ])
      // Each one's control is in the HTML, so there is something to reach for.
      for (const island of chrome) expect(island.inner.length).toBeGreaterThan(0)
      // Chrome takes no props at all. `MobileNavIsland` computing its own
      // catalog instead of receiving one is what keeps 17.3 MB of duplicated
      // props out of the build (astro/DESIGN.md, "props designed out").
      for (const island of islands) expect(island.props).toEqual({})
    })

    it('Toaster is not imported or rendered in BaseLayout', () => {
      // An absence, so the source is the honest place to check it: a `Toaster`
      // that renders nothing on the server would slip past a markup assertion
      // while still shipping the toaster to every page.
      const source = readFileSync(resolve(appRoot, 'src/reference/layouts/BaseLayout.tsx'), 'utf-8')
      expect(source).not.toContain('Toaster')

      // …and the rendered document really has no toast region (the kit's
      // `st-toaster`).
      const { markup } = renderIslands(
        <BaseLayout meta={{}} pathname="/">
          {null}
        </BaseLayout>
      )
      expect(markup).not.toContain('st-toaster')
    })
  })

  describe('the marker contract binds to Islands.astro', () => {
    it('every island a page emits is one Islands.astro renders', () => {
      // `name` is matched at build time in `astro/components/Islands.astro`,
      // so an island it has no branch for would render nothing.
      const source = readFileSync(resolve(appRoot, 'astro/components/Islands.astro'), 'utf-8')
      const emitted = [
        ...renderIslands(<TopNavigation />).islands,
        ...renderIslands(
          <EntityView item={firstEntity('roll-tables', true)} schemaId="roll-tables" />
        ).islands
      ]
      expect(emitted.length).toBeGreaterThan(0)
      for (const island of emitted) {
        expect(source).toContain(`name === '${island.name as IslandName}'`)
      }
    })
  })
})
