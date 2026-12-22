/**
 * The sheet pane in a Game: your unit reads your own store until the Game's
 * listing holds it, then the listing. The pane stays up across that change,
 * though each store calls its own hooks.
 */

import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test'
import { act, cleanup, render } from '@testing-library/react'
import { pilotFixture } from '../../components/__tests__/fixtures'
import { installServerMocks, setQueryAnswers } from '../../components/__tests__/serverMock'
import type { SheetChoice } from '../sheetOnScreen.model'

const serverMocks = await installServerMocks({ router: true })

const { PlaySheetPane } = await import('../PlaySheetPane')
const { hydrateStores } = await import('../../components/__tests__/hydrateStores')
const { useUnits } = await import('../../replica/units')

const GAME = 'g1'
const HELD = pilotFixture({ id: 'pane-wren', name: 'Wren', callsign: 'Held Wren' })
const LISTED = { ...HELD, callsign: 'Listed Wren' }
const WREN: SheetChoice = { kind: 'pilot', id: HELD.id, name: 'Wren', yours: true }

function answerListed(listed: boolean) {
  setQueryAnswers({
    'games.listing': {
      pilots: listed ? [{ _id: 'row-wren', appId: HELD.id, ownerId: 'u-me', body: LISTED }] : [],
      mechs: [],
      crawlers: [],
      npcs: [],
      softLinks: [],
      primaryCrawlerId: null
    }
  })
}

beforeEach(async () => {
  await hydrateStores()
  useUnits.setState({ pilots: [HELD] })
})

afterEach(() => {
  cleanup()
  useUnits.setState({ pilots: [] })
})

afterAll(() => {
  serverMocks.restore()
})

test('your unit’s sheet stays up as the Campaign’s listing gains it, and loses it', async () => {
  const pane = () => (
    <PlaySheetPane
      shown={WREN}
      sections={[[WREN]]}
      gameId={GAME}
      onShow={() => undefined}
      onClose={() => undefined}
    />
  )

  answerListed(false)
  const { container, rerender } = render(pane())
  const title = () => container.querySelector('h1')?.textContent
  expect(title()).toContain('Held Wren')

  answerListed(true)
  await act(async () => rerender(pane()))
  expect(title()).toContain('Listed Wren')

  answerListed(false)
  await act(async () => rerender(pane()))
  expect(title()).toContain('Held Wren')
})
