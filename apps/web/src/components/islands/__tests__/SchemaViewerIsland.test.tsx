import { afterEach, describe, expect, it, spyOn } from 'bun:test'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import {
  getEntitySchemas,
  getModel,
  getSources,
  getTechLevel,
  getTree,
  getUniqueSources,
  getUniqueTechLevels,
  getUniqueTrees
} from 'salvageunion-reference'
import { SchemaViewerIsland } from '../SchemaViewerIsland'

const entitySchemas = getEntitySchemas()

/**
 * The tests that render a whole schema's listing (every ability, every
 * system): measured alone under coverage at 5.2–6.1 s, over Bun's 5 s default.
 */
const HEAVY = 15_000

/** Narrowing guard for fixture lookups — fails the test loudly instead of `!`. */
function required<T>(value: T | null | undefined, label: string): T {
  if (value == null) throw new Error(`Expected ${label} to exist`)
  return value
}

describe('SchemaViewerIsland', () => {
  // The island now reads/writes filter state to the URL. Reset the location
  // between tests so a leaked ?q=/?tl= doesn't silently filter later renders.
  // (happy-dom only reflects a location change from an href assignment, not from
  // a relative replaceState, so reset via href.)
  afterEach(() => {
    cleanup()
    window.location.href = 'http://localhost/'
  })

  it("names the rail's facets: the Tech Level toggle and the Source menu", () => {
    const firstSchema = required(entitySchemas[0], 'first entity schema')

    const { container } = render(
      <SchemaViewerIsland
        schemaId={firstSchema.id}
        techLevels={[1, 2, 3]}
        sources={['Core', 'Rig']}
      />
    )

    // Scope to the rail: entity cards also surface a "Tech Level" cell in the grid.
    const filterRail = required(container.querySelector<HTMLElement>('.su-rail'), 'the filter rail')
    expect(within(filterRail).getByRole('group', { name: 'Tech Level' })).toBeTruthy()
    expect(within(filterRail).getByRole('combobox', { name: 'Source' })).toBeTruthy()
  })

  it('with a band, the band holds only the view toggle; search and filters are the bar over the list (L10)', () => {
    const { container } = render(
      <SchemaViewerIsland
        schemaId="systems"
        band={{
          title: 'Systems',
          tone: 'mech',
          trail: [
            { name: 'Reference', url: '/reference/' },
            { name: 'Systems', url: '/systems/' }
          ]
        }}
        techLevels={[1, 2, 3]}
        sources={['Core', 'Rig']}
      />
    )

    const band = required(container.querySelector<HTMLElement>('.su-chapter-band'), 'the band')
    expect(within(band).getByRole('heading', { level: 1 }).textContent).toBe('Systems')
    // The trail rides the title's cut-out, as the layout's does.
    expect(within(band).getByRole('navigation', { name: 'Breadcrumb' })).toBeTruthy()
    // The band's one control is List | Catalog: no search, no facet, no filter status.
    expect(within(band).queryByRole('searchbox')).toBeNull()
    expect(within(band).queryByRole('combobox')).toBeNull()
    expect(within(band).queryByRole('group', { name: 'Tech Level' })).toBeNull()
    expect(band.querySelector('.su-rail__status, .su-rail__facets, .su-rail__search')).toBeNull()
    for (const rail of band.querySelectorAll<HTMLElement>('.su-rail')) {
      expect(rail.dataset.part).toBe('view')
    }
    // The search and the facets are one bar at the top of the list, on the page ground.
    const bar = required(
      container.querySelector<HTMLElement>('.su-listing-page .su-listing-page__filters .su-rail'),
      'the filter bar over the list'
    )
    expect(within(bar).getByRole('searchbox', { name: 'Filter items by name' })).toBeTruthy()
    expect(within(bar).getByRole('group', { name: 'Tech Level' })).toBeTruthy()
    expect(within(bar).queryByRole('group', { name: 'View' })).toBeNull()
  })

  it('renders filter buttons when multiple tech levels exist', () => {
    const firstSchema = required(entitySchemas[0], 'first entity schema')

    const { container } = render(
      <SchemaViewerIsland schemaId={firstSchema.id} techLevels={[1, 2, 3]} sources={['Core']} />
    )

    const filterButtons = container.querySelectorAll('button[aria-pressed]')
    expect(filterButtons.length).toBeGreaterThan(0)
  })

  it('name filter: typing a nonsense string shows the empty state', () => {
    const systemsModel = required(getModel('systems'), 'systems model')
    const entities = systemsModel.all()

    render(
      <SchemaViewerIsland
        schemaId="systems"
        techLevels={getUniqueTechLevels(entities)}
        sources={getUniqueSources(entities)}
      />
    )

    const nameInput = screen.getByRole('searchbox', {
      name: 'Filter items by name'
    })
    fireEvent.change(nameInput, { target: { value: 'zzzznope' } })

    expect(screen.getByText('No entry fits all of these filters.')).toBeTruthy()
    cleanup()
  })

  it('name filter: Clear-filters button clears name input and restores cards', () => {
    // A short listing: every card is drawn twice, and the systems' ~180 cost seconds.
    const baysModel = required(getModel('crawler-bays'), 'crawler bays model')
    const entities = baysModel.all()

    render(
      <SchemaViewerIsland
        schemaId="crawler-bays"
        techLevels={getUniqueTechLevels(entities)}
        sources={getUniqueSources(entities)}
      />
    )

    const nameInput = screen.getByRole('searchbox', {
      name: 'Filter items by name'
    })
    fireEvent.change(nameInput, { target: { value: 'zzzznope' } })

    expect(screen.getByText('No entry fits all of these filters.')).toBeTruthy()

    const clearBtn = screen.getByRole('button', { name: 'Clear filters' })
    fireEvent.click(clearBtn)

    const links = document.querySelectorAll('.su-listing__groups tbody th a')
    expect(links.length).toBe(entities.length)
    cleanup()
  })

  it('Skip to results follows the filters, and Enter in the name filter lands on the first result (RR6-14)', () => {
    const entities = required(getModel('crawler-bays'), 'crawler bays model').all()
    render(
      <SchemaViewerIsland
        schemaId="crawler-bays"
        techLevels={getUniqueTechLevels(entities)}
        sources={getUniqueSources(entities)}
      />
    )
    const skip = screen.getByRole('link', { name: 'Skip to results' })
    expect(skip.getAttribute('href')).toBe('#srd-listing-results')
    const nameInput = screen.getByRole('searchbox', { name: 'Filter items by name' })
    fireEvent.keyDown(nameInput, { key: 'Enter' })
    const first = document.querySelector('#srd-listing-results a[href]')
    expect(first).toBeTruthy()
    expect(document.activeElement).toBe(first)
    cleanup()
  })

  it('name filter: typing a known entity name shows only matching cards', () => {
    const systemsModel = required(getModel('systems'), 'systems model')
    const entities = systemsModel.all()
    // ".50 Cal Machine Gun" is a known system — use a substring that is unique
    const knownName = '.50 Cal Machine Gun'

    render(
      <SchemaViewerIsland
        schemaId="systems"
        techLevels={getUniqueTechLevels(entities)}
        sources={getUniqueSources(entities)}
      />
    )

    const nameInput = screen.getByRole('searchbox', {
      name: 'Filter items by name'
    })
    fireEvent.change(nameInput, { target: { value: knownName } })

    const links = document.querySelectorAll('.su-listing__groups tbody th a')
    const matching = entities.filter(e => e.name.toLowerCase().includes(knownName.toLowerCase()))
    expect(links.length).toBe(matching.length)
    expect(links.length).toBeGreaterThan(0)
    cleanup()
  })

  it(
    'shows an empty state with a clear-filters action when filters match nothing',
    () => {
      const firstSchema = required(entitySchemas[0], 'first entity schema')
      const model = required(getModel(firstSchema.id), `model for ${firstSchema.id}`)
      const entities = model.all()

      render(
        <SchemaViewerIsland
          schemaId={firstSchema.id}
          techLevels={[1, 2, 3]}
          sources={['Core', 'Rig', 'Nope']}
        />
      )

      // Pick the 'Nope' source — no entity carries it, so the grid empties and
      // the empty-state message + clear button appear.
      fireEvent.change(screen.getByRole('combobox', { name: 'Source' }), {
        target: { value: 'Nope' }
      })

      expect(screen.getByText('No entry fits all of these filters.')).toBeTruthy()

      // Clicking "Clear filters" should restore entity cards.
      const clearBtn = screen.getByRole('button', { name: 'Clear filters' })
      fireEvent.click(clearBtn)

      const links = document.querySelectorAll('.su-listing__groups tbody th a')
      expect(links.length).toBe(entities.length)
    },
    HEAVY
  )

  it('a source filter counts reprints: ?source= lists every system the Starter Set prints', () => {
    const starter = 'Salvage Union Starter Set'
    const systems = required(getModel('systems'), 'systems model').all()
    const inTheBox = systems.filter(s => getSources(s).includes(starter))
    // Most of the box's systems are Workshop Manual systems it reprints.
    expect(inTheBox.length).toBeGreaterThan(
      systems.filter(s => (s as { source?: string }).source === starter).length
    )
    window.location.href = `http://localhost/systems/?${new URLSearchParams({ source: starter })}`

    const { container } = render(
      <SchemaViewerIsland
        schemaId="systems"
        techLevels={getUniqueTechLevels(systems)}
        sources={getUniqueSources(systems)}
      />
    )
    expect(container.querySelectorAll('tbody:not(.su-ledger__sizer) tr').length).toBe(
      inTheBox.length
    )
    const select = screen.getByRole('combobox', { name: 'Source' }) as HTMLSelectElement
    expect(select.value).toBe(starter)
  })

  it('URL sync: initializes the name filter from ?q= on mount', () => {
    const systemsModel = required(getModel('systems'), 'systems model')
    const entities = systemsModel.all()
    const knownName = '.50 Cal Machine Gun'
    window.location.href = `http://localhost/systems/?q=${encodeURIComponent(knownName)}`

    render(
      <SchemaViewerIsland
        schemaId="systems"
        techLevels={getUniqueTechLevels(entities)}
        sources={getUniqueSources(entities)}
      />
    )

    const nameInput = screen.getByRole('searchbox', { name: 'Filter items by name' })
    if (!(nameInput instanceof HTMLInputElement)) throw new Error('expected an <input> searchbox')
    expect(nameInput.value).toBe(knownName)

    // Only the matching card(s) render — the shared view was restored.
    const links = document.querySelectorAll('.su-listing__groups tbody th a')
    const matching = entities.filter(e => e.name.toLowerCase().includes(knownName.toLowerCase()))
    expect(links.length).toBe(matching.length)
    expect(links.length).toBeGreaterThan(0)
  })

  it('URL sync: initializes the tech-level filter from ?tl= on mount', () => {
    const systemsModel = required(getModel('systems'), 'systems model')
    const entities = systemsModel.all()
    const techLevels = getUniqueTechLevels(entities)
    // Pick a numeric tech level that partitions the dataset (some in, some out).
    const level = required(
      techLevels.find(
        tl =>
          typeof tl === 'number' && entities.some(e => getTechLevel(e)?.toString() === String(tl))
      ),
      'a numeric tech level present in the dataset'
    )
    window.location.href = `http://localhost/systems/?tl=${level}`

    render(
      <SchemaViewerIsland
        schemaId="systems"
        techLevels={techLevels}
        sources={getUniqueSources(entities)}
      />
    )

    const links = document.querySelectorAll('.su-listing__groups tbody th a')
    const matching = entities.filter(e => getTechLevel(e)?.toString() === String(level))
    expect(links.length).toBe(matching.length)
    expect(links.length).toBeGreaterThan(0)
    expect(links.length).toBeLessThan(entities.length)
  })

  it('tree filter: renders a Tree menu for the abilities schema', () => {
    const abilitiesModel = required(getModel('abilities'), 'abilities model')
    const entities = abilitiesModel.all()

    const { container } = render(
      <SchemaViewerIsland
        schemaId="abilities"
        techLevels={getUniqueTechLevels(entities)}
        sources={getUniqueSources(entities)}
        trees={getUniqueTrees(entities)}
      />
    )

    const filterRail = required(container.querySelector<HTMLElement>('.su-rail'), 'the filter rail')
    expect(within(filterRail).getByRole('combobox', { name: 'Tree' })).toBeTruthy()
  })

  it('draws each ability tree on its track: Compacts numbered 1-2-3, a Legendary tree its "or"', () => {
    const abilitiesModel = required(getModel('abilities'), 'abilities model')
    const entities = abilitiesModel.all()
    window.location.href = 'http://localhost/abilities/?view=tree'

    const { container } = render(
      <SchemaViewerIsland
        schemaId="abilities"
        techLevels={getUniqueTechLevels(entities)}
        sources={getUniqueSources(entities)}
        trees={getUniqueTrees(entities)}
      />
    )

    const trackOf = (tree: string) =>
      required(
        container.querySelector<HTMLElement>(
          `section[aria-label="${tree} Tree"] .su-ability-track`
        ),
        `${tree}'s track`
      )
    const forging = trackOf('Forging')
    expect(forging.dataset.track).toBe('core')
    expect(
      [...forging.querySelectorAll('.su-ability-track__tier .su-entity-compact__tier')].map(
        n => n.textContent
      )
    ).toEqual(['1', '2', '3'])
    expect(trackOf('Advanced Engineer').dataset.track).toBe('advanced')
    expect(trackOf('Fabricator').dataset.track).toBe('hybrid')
    const legendary = trackOf('Legendary Engineer')
    expect(legendary.dataset.track).toBe('legendary')
    expect(legendary.querySelector('.su-ability-track__tier .su-entity-compact__tier')).toBeNull()
    expect(legendary.querySelectorAll('.su-ability-track__or')).toHaveLength(1)
    // The Generic Abilities have no tiers and no order: plain rows, no track.
    expect(
      container.querySelector('section[aria-label="Generic Tree"] .su-ability-track')
    ).toBeNull()
  })

  it('tree filter: picking a tree shows only that tree’s abilities', () => {
    const abilitiesModel = required(getModel('abilities'), 'abilities model')
    const entities = abilitiesModel.all()
    const trees = getUniqueTrees(entities)
    // Pick a tree that partitions the dataset (some in, some out).
    const tree = required(trees[0], 'at least one ability tree')

    render(
      <SchemaViewerIsland
        schemaId="abilities"
        techLevels={getUniqueTechLevels(entities)}
        sources={getUniqueSources(entities)}
        trees={trees}
      />
    )

    fireEvent.change(screen.getByRole('combobox', { name: 'Tree' }), { target: { value: tree } })

    const links = document.querySelectorAll('.su-listing__groups tbody th a')
    const matching = entities.filter(e => getTree(e) === tree)
    expect(links.length).toBe(matching.length)
    expect(links.length).toBeGreaterThan(0)
    expect(links.length).toBeLessThan(entities.length)
    cleanup()
  })

  it('tree filter URL sync: initializes the tree filter from ?tree= on mount', () => {
    const abilitiesModel = required(getModel('abilities'), 'abilities model')
    const entities = abilitiesModel.all()
    const trees = getUniqueTrees(entities)
    const tree = required(trees[0], 'at least one ability tree')
    window.location.href = `http://localhost/abilities/?tree=${encodeURIComponent(tree)}`

    render(
      <SchemaViewerIsland
        schemaId="abilities"
        techLevels={getUniqueTechLevels(entities)}
        sources={getUniqueSources(entities)}
        trees={trees}
      />
    )

    const links = document.querySelectorAll('.su-listing__groups tbody th a')
    const matching = entities.filter(e => getTree(e) === tree)
    expect(links.length).toBe(matching.length)
    expect(links.length).toBeGreaterThan(0)
    expect(links.length).toBeLessThan(entities.length)
  })

  it('URL sync: writes the name filter to the URL on change (replaceState)', () => {
    const systemsModel = required(getModel('systems'), 'systems model')
    const entities = systemsModel.all()
    window.location.href = 'http://localhost/systems/'
    // Spy after mount so the initial (idempotent) sync doesn't count; assert the
    // change-driven write. happy-dom doesn't reflect a relative replaceState into
    // location, so verify the call argument rather than location.search.
    const replaceSpy = spyOn(window.history, 'replaceState')

    try {
      render(
        <SchemaViewerIsland
          schemaId="systems"
          techLevels={getUniqueTechLevels(entities)}
          sources={getUniqueSources(entities)}
        />
      )

      const nameInput = screen.getByRole('searchbox', { name: 'Filter items by name' })
      fireEvent.change(nameInput, { target: { value: 'machine' } })

      const urls = replaceSpy.mock.calls.map(c => String(c[2]))
      expect(urls.some(u => u.includes('q=machine'))).toBe(true)
    } finally {
      replaceSpy.mockRestore()
    }
  })

  // Every listing opens on its List, one Ledger; its Catalog is one flat grid
  // of CompactIndexes with no group headings (`listingView.ts`).
  describe('the List and the Catalog', () => {
    const chassisEntities = () => required(getModel('chassis'), 'chassis model').all()
    const renderChassis = () => {
      const entities = chassisEntities()
      return render(
        <SchemaViewerIsland
          schemaId="chassis"
          techLevels={getUniqueTechLevels(entities)}
          sources={getUniqueSources(entities)}
          hasArt
        />
      )
    }
    const openCatalog = () => fireEvent.click(screen.getByRole('button', { name: 'Catalog' }))

    it('opens on the List: one Ledger, a line per entity, each a link, beside its Catalog', () => {
      const { container } = renderChassis()
      expect(container.querySelector('.su-listing[data-view="list"]')).toBeTruthy()
      expect(container.querySelectorAll('table')).toHaveLength(1)
      expect(container.querySelectorAll('tbody:not(.su-ledger__sizer) tr').length).toBe(
        chassisEntities().length
      )
      expect(container.querySelector('.su-listing__tiles')).toBeNull()
      expect(container.querySelector('tbody a[href="/chassis/gopher/"]')).toBeTruthy()
      const views = required(
        container.querySelector<HTMLElement>('.su-rail__view'),
        'the view toggle'
      )
      expect(
        within(views)
          .getAllByRole('button')
          .map(b => b.textContent)
      ).toEqual(['List', 'Catalog'])
    })

    it('the List’s columns are the stat line in the book’s order, then the chassis ability', () => {
      const { container } = renderChassis()
      const heads = [...container.querySelectorAll('thead th')].map(th => th.textContent)
      expect(heads.slice(1)).toEqual([
        'Salvage',
        'Structure',
        'Energy',
        'Systems',
        'Modules',
        'Heat',
        'Cargo',
        'Chassis Ability'
      ])
    })

    it('the Catalog is one art-first CompactIndex per entity, in one flat grid with no group heading (E2)', () => {
      const { container } = renderChassis()
      openCatalog()
      expect(container.querySelector('.su-listing[data-view="catalog"]')).toBeTruthy()
      expect(container.querySelector('table')).toBeNull()
      const groups = container.querySelectorAll('.su-listing__group')
      expect(groups.length).toBe(1)
      expect(groups[0]?.getAttribute('aria-label')).toBeNull()
      const tiles = container.querySelectorAll('.su-listing__tiles > li > a.su-entity-index')
      expect(tiles.length).toBe(chassisEntities().length)
      // Art from the CDN's 440 derivative, its box sized before it loads.
      // The opening row's art loads at once and first (it is the page's
      // largest paint); every tile after it, lazily.
      const imgs = [...container.querySelectorAll('.su-entity-index__art img')]
      const img = required(imgs[0], 'a tile image')
      expect(img.getAttribute('src')).toMatch(
        /^https:\/\/assets\.salvageunion\.io\/.+-440q80\.webp$/
      )
      expect(imgs.map(el => el.getAttribute('loading'))).toEqual(
        imgs.map((_, i) => (i < 4 ? 'eager' : 'lazy'))
      )
      expect(img.getAttribute('fetchpriority')).toBe('high')
      expect(imgs[4]?.getAttribute('fetchpriority')).toBeNull()
    })

    it('a Catalog tile carries its entity’s lore under its cells', () => {
      const { container } = renderChassis()
      openCatalog()
      const gopher = required(
        container.querySelector<HTMLElement>('.su-listing__tiles a[aria-label="Gopher"]'),
        'the Gopher tile'
      )
      expect(gopher.querySelector('p')?.textContent).toStartWith(
        "The 'TC40' Gopher was originally designed"
      )
    })

    it('keeps its count and status line, filtered or not; a removable token only while a filter is on (K17)', () => {
      const { container } = renderChassis()
      const all = chassisEntities().length
      const tally = () => container.querySelector('.su-rail__tally')?.textContent
      const status = required(container.querySelector('.su-rail__status'), 'the status line')
      expect(tally()).toBe(`${all} of ${all} shown`)
      expect(status.textContent).toBe(`${all} of ${all} shownBook order`)
      fireEvent.click(screen.getByRole('button', { name: 'Tech Level 2' }))
      const matching = chassisEntities().filter(e => getTechLevel(e) === 2)
      expect(tally()).toBe(`${matching.length} of ${all} shown`)
      expect(container.querySelector('.su-rail__status')?.textContent).toContain('Tech 2')
      expect(container.querySelectorAll('tbody:not(.su-ledger__sizer) > tr').length).toBe(
        matching.length
      )
      fireEvent.click(screen.getByRole('button', { name: 'Remove Tech Level 2' }))
      expect(tally()).toBe(`${all} of ${all} shown`)
      expect(container.querySelector('.su-rail__status')?.textContent).toBe(
        `${all} of ${all} shownBook order`
      )
    })

    it(
      'a schema with no art takes the Catalog’s wider art-less columns',
      () => {
        window.location.href = 'http://localhost/systems/?view=catalog'
        const systems = required(getModel('systems'), 'systems model').all()
        const { container } = render(
          <SchemaViewerIsland
            schemaId="systems"
            techLevels={getUniqueTechLevels(systems)}
            sources={getUniqueSources(systems)}
          />
        )
        expect(container.querySelector('.su-listing[data-catalog]')).toBeTruthy()
        expect(container.querySelectorAll('.su-listing__tiles > li').length).toBe(systems.length)
      },
      HEAVY
    )

    it('a ?view=tree link elsewhere is ignored', () => {
      window.location.href = 'http://localhost/systems/?view=tree'
      const systems = required(getModel('systems'), 'systems model').all()
      const { container } = render(
        <SchemaViewerIsland
          schemaId="systems"
          techLevels={getUniqueTechLevels(systems)}
          sources={getUniqueSources(systems)}
        />
      )
      expect(container.querySelector('.su-listing[data-view="list"]')).toBeTruthy()
      expect(container.querySelector('.su-listing[data-catalog]')).toBeNull()
    })
  })

  // The abilities offer their Tree (each tree under its heading on its
  // track) beside the List; their Catalog is flat, by name.
  describe('the abilities’ Tree', () => {
    const abilities = () => required(getModel('abilities'), 'abilities model').all()
    const renderAbilities = () =>
      render(
        <SchemaViewerIsland
          schemaId="abilities"
          techLevels={getUniqueTechLevels(abilities())}
          sources={getUniqueSources(abilities())}
          trees={getUniqueTrees(abilities())}
        />
      )

    it('offers List | Tree | Catalog, opens on the List, and the Tree heads each tree', () => {
      const { container } = renderAbilities()
      const views = required(
        container.querySelector<HTMLElement>('.su-rail__view'),
        'the view toggle'
      )
      expect(
        within(views)
          .getAllByRole('button')
          .map(b => b.textContent)
      ).toEqual(['List', 'Tree', 'Catalog'])
      expect(screen.getByRole('button', { name: 'List' }).getAttribute('aria-pressed')).toBe('true')
      expect(container.querySelectorAll('tbody:not(.su-ledger__sizer) tr').length).toBe(
        abilities().length
      )
      fireEvent.click(screen.getByRole('button', { name: 'Tree' }))
      expect(container.querySelector('section[aria-label="Forging Tree"]')).toBeTruthy()
    })

    it(
      'the Catalog is one flat grid of CompactIndexes, by name, under no tree heading',
      () => {
        const { container } = renderAbilities()
        fireEvent.click(screen.getByRole('button', { name: 'Catalog' }))
        expect(container.querySelector('.su-ability-track')).toBeNull()
        const groups = container.querySelectorAll('.su-listing__group')
        expect(groups.length).toBe(1)
        expect(groups[0]?.getAttribute('aria-label')).toBeNull()
        const names = [
          ...container.querySelectorAll('.su-listing__tiles > li > a[aria-label]')
        ].map(tile => tile.getAttribute('aria-label') ?? '')
        expect(names.length).toBe(abilities().length)
        expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
      },
      HEAVY
    )

    it(
      'remembers the choice, and a chosen view rides the URL',
      () => {
        const replaceSpy = spyOn(window.history, 'replaceState')
        try {
          renderAbilities()
          fireEvent.click(screen.getByRole('button', { name: 'Catalog' }))
          expect(window.localStorage.getItem('srd:listing-view:abilities')).toBe('catalog')
          const urls = replaceSpy.mock.calls.map(c => String(c[2]))
          expect(urls.some(u => u.includes('view=catalog'))).toBe(true)
        } finally {
          replaceSpy.mockRestore()
        }
        cleanup()
        window.localStorage.clear()
        window.location.href = 'http://localhost/abilities/?view=catalog'
        renderAbilities()
        expect(screen.getByRole('button', { name: 'Catalog' }).getAttribute('aria-pressed')).toBe(
          'true'
        )
      },
      HEAVY
    )
  })

  // The page hands the roll tables their top-level ids (`listingEntries`): the
  // island lists those alone, in its List and in its Catalog.
  describe('the roll tables', () => {
    const tables = () => required(getModel('roll-tables'), 'roll-tables model').all()
    const listed = ['Core Mechanic', 'Callsign Table', 'Meteor Encounter']
    const renderTables = () => {
      const entryIds = tables()
        .filter(table => listed.includes(table.name))
        .map(table => table.id)
      return render(
        <SchemaViewerIsland
          schemaId="roll-tables"
          techLevels={[]}
          sources={getUniqueSources(tables())}
          entryIds={entryIds}
        />
      )
    }

    it('lists only the ids it is handed, with no book headings', () => {
      const { container } = renderTables()
      const names = [...container.querySelectorAll('tbody th a')].map(a => a.textContent)
      expect(names.sort()).toEqual([...listed].sort())
      expect(container.querySelectorAll('.su-listing__group').length).toBe(1)
      // The rail counts what the listing lists.
      expect(screen.queryByRole('searchbox', { name: 'Filter items by name' })).toBeNull()
    })

    it('its Catalog lists the same, each with its lead', () => {
      window.location.href = 'http://localhost/roll-tables/?view=catalog'
      const { container } = renderTables()
      const tiles = [...container.querySelectorAll('.su-listing__tiles > li > a[aria-label]')]
      expect(tiles.map(tile => tile.getAttribute('aria-label')).sort()).toEqual([...listed].sort())
      for (const tile of tiles) expect(tile.querySelector('p')?.textContent).toBeTruthy()
    })
  })
})
