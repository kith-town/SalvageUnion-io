/**
 * A pilot's own page shows what is theirs too: a tab each for their mech, their
 * crawler and every companion, each its whole sheet.
 */

import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { render, screen, within } from '@testing-library/react'
import { crawlerFixture, mechFixture, pilotFixture } from '../../../components/__tests__/fixtures'
import { hydrateStores } from '../../../components/__tests__/hydrateStores'
import { installServerMocks } from '../../../components/__tests__/serverMock'
import { makeReadOnlySheetStore } from '../readOnlySheetStore.model'
import type { SheetTab } from '../sheetTab.model'
import { atTab } from './sheetTabs'

// Module scope, before the imports below — see `serverMock.ts`.
const serverMocks = await installServerMocks()
afterAll(() => serverMocks.restore())

const { Sheet } = await import('../Sheet')
const { SheetOwnsPage } = await import('../sheetTab.model')

beforeAll(hydrateStores)
afterEach(() => atTab(''))

const drone = (id: string, name?: string) => ({
  id,
  hostSchema: 'drones' as const,
  hostRef: 'sestra-drone',
  conditions: [],
  ...(name ? { name } : {}),
  systems: [],
  modules: []
})
const pilot = pilotFixture({ id: 'pilot-linked', callsign: 'Wren' })
const mech = mechFixture({
  id: 'mech-linked',
  name: 'Tin Dog',
  chassisRef: 'mule',
  description: 'Painted twice.',
  partners: [drone('d1', 'Pip'), drone('d2'), drone('d3')]
})
const crawler = crawlerFixture({ id: 'crawler-linked', name: 'Tenacity' })
const link = (
  type: 'mech-to-pilot' | 'pilot-to-crawler',
  from: { type: 'mech' | 'pilot'; id: string },
  to: { type: 'pilot' | 'crawler'; id: string }
) => ({ id: type, type, from, to, createdAt: 0 })
const softLinks = [
  link('mech-to-pilot', { type: 'mech', id: mech.id }, { type: 'pilot', id: pilot.id }),
  link('pilot-to-crawler', { type: 'pilot', id: pilot.id }, { type: 'crawler', id: crawler.id })
]

function show(
  tab: SheetTab | '',
  {
    linked = true,
    ownsPage = true,
    hrefFor
  }: {
    linked?: boolean
    ownsPage?: boolean
    hrefFor?: (kind: string, id: string) => string | undefined
  } = {}
) {
  atTab(tab)
  const store = makeReadOnlySheetStore({
    pilots: [pilot],
    mechs: [mech],
    crawlers: [crawler],
    npcs: [],
    softLinks: (linked ? softLinks : []) as never
  })
  return render(
    <SheetOwnsPage.Provider value={ownsPage}>
      <Sheet kind="pilot" id={pilot.id} store={store} readOnly {...(hrefFor ? { hrefFor } : {})} />
    </SheetOwnsPage.Provider>
  )
}

const tabs = () =>
  [...screen.getByRole('navigation', { name: 'Sheet pages' }).children].map(tab => tab.textContent)

describe('a pilot’s linked sheets', () => {
  test('a tab each, after the Sheet; companions by name, two alike by number', () => {
    show('')
    const [sheet, mechTab, crawlerTab, pip, second, third, ...rest] = tabs()
    expect([sheet, mechTab, crawlerTab, pip]).toEqual(['Sheet', 'Mech', 'Crawler', 'Pip'])
    expect(third).toBe(`${second} 2`)
    expect(rest).toEqual(['Related units', 'Story'])
    // The tabs are the way to them: no Pilot | Mech switch beside.
    expect(screen.queryByRole('navigation', { name: 'Assigned sheets' })).toBeNull()
  })

  test('a pilot with none has none, and an address that names one is the Sheet', () => {
    show('mech', { linked: false })
    expect(tabs()).toEqual(['Sheet', 'Related units', 'Story'])
    expect(screen.getByRole('link', { name: 'Sheet' }).getAttribute('aria-current')).toBe('page')
  })

  test('one the viewer may not open has no tab, nor have its companions', () => {
    show('', { hrefFor: kind => (kind === 'mech' ? undefined : `/p/${kind}`) })
    expect(tabs()).toEqual(['Sheet', 'Crawler', 'Related units', 'Story'])
  })

  test('inside another page a sheet has only its own pages', () => {
    show('', { ownsPage: false })
    expect(tabs()).toEqual(['Sheet', 'Related units', 'Story'])
  })

  test('the Mech tab is the mech’s whole sheet, under the pilot’s name and numbers', () => {
    const { container } = show('mech')
    expect(container.querySelectorAll('main')).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Wren')
    expect(screen.getByRole('group', { name: 'Wren vitals' })).toBeTruthy()
    const inset = within(screen.getByRole('region', { name: '“Tin Dog” Mech' }))
    expect(inset.getByRole('group', { name: 'Tin Dog vitals' })).toBeTruthy()
    expect(inset.getByText('Cargo', { selector: 'h2, h2 *' })).toBeTruthy()
    expect(inset.getByText('Painted twice.')).toBeTruthy()
    expect(inset.getByRole('link', { name: /Open the page of Tin Dog/ }).getAttribute('href')).toBe(
      '/mechs/mech-linked'
    )
  })

  test('the Crawler tab is the crawler’s', () => {
    show('crawler')
    expect(screen.getByRole('group', { name: 'Tenacity vitals' })).toBeTruthy()
  })

  test('a companion’s tab is that companion’s sheet, with no link to a page it has not', async () => {
    show('companion-d1')
    expect(await screen.findByRole('group', { name: 'Pip vitals' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: /Open the page/ })).toBeNull()
  })
})
