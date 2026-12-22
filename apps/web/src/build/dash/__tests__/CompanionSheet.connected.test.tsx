/**
 * `CompanionSheetView`, connected: the page stays up when its host turns from
 * yours into a crewmate's and back. A held copy can outlive its ownership, so
 * a mounted page moves between the viewer's own store and the Game's listing
 * as `entities.locate` answers, and each store calls its own hooks.
 */

import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test'
import { act, cleanup, render, screen } from '@testing-library/react'
import { mechFixture } from '../../../components/__tests__/fixtures'
import { must } from '../../../components/__tests__/must'
import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'
import { mechPartnerSeeds, syncPartners } from '../../../lib/rules/partnerGrants'
import { closeRooms, serve } from '../../../replica/__tests__/fakeRooms'

const serverMocks = await installServerMocks({ router: true })

const { CompanionSheetView } = await import('../CompanionSheet')
const { SyncContext } = await import('../../../replica/syncContext')
const { hydrateStores } = await import('../../../components/__tests__/hydrateStores')
const { useUnits } = await import('../../../replica/units')

const GAME = 'g1'
const CONNECTED = { status: 'live' as const, canWrite: true, outdated: false }

const MECH = mechFixture({
  id: 'm-changed-hands',
  name: 'Custos',
  chassisRef: 'little-sestra',
  gameId: GAME,
  partners: must(
    syncPartners(undefined, mechPartnerSeeds('little-sestra', 'Surveyor'), { reseedLoadout: true })
  )
})

function answerMayEdit(mayEdit: boolean) {
  setQueryAnswers({
    'entities.locate': { id: MECH.id, gameId: GAME, mayEdit },
    'games.listing': {
      pilots: [],
      mechs: [{ _id: 'row-mech', appId: MECH.id, ownerId: 'u-them', body: MECH }],
      crawlers: [],
      npcs: [],
      softLinks: [],
      primaryCrawlerId: null
    },
    'account.me': { _id: 'u-me' }
  })
}

beforeEach(async () => {
  await hydrateStores()
  serve(GAME, { members: [] })
  useUnits.setState({ mechs: [MECH] })
})

afterEach(() => {
  cleanup()
  closeRooms()
  useUnits.setState({ mechs: [] })
})

afterAll(() => {
  serverMocks.restore()
})

test('the page stays up as its host turns from yours into a crewmate’s, and back', async () => {
  const drone = must(MECH.partners?.[0])
  const view = () => (
    <SyncContext.Provider value={CONNECTED}>
      <CompanionSheetView hostKind="mech" hostId={MECH.id} partnerId={drone.id} />
    </SyncContext.Provider>
  )
  const steps = () => screen.queryAllByRole('button', { name: /^Increase/ })

  answerMayEdit(true)
  const { rerender } = render(view())
  expect(steps().length).toBeGreaterThan(0)

  answerMayEdit(false)
  await act(async () => rerender(view()))
  expect(screen.getByRole('table', { name: /Systems/ })).toBeTruthy()
  expect(steps()).toHaveLength(0)

  answerMayEdit(true)
  await act(async () => rerender(view()))
  expect(steps().length).toBeGreaterThan(0)
})
