import { afterAll, afterEach, describe, expect, test } from 'bun:test'
import { act, cleanup, render } from '@testing-library/react'

/**
 * `RetiredPlay` — where an old link to a pilot's Play lands (play.md §1), by
 * what its id names and who holds it.
 */

import { mechFixture, pilotFixture } from '../../components/__tests__/fixtures'
import type { QueryAnswers } from '../../components/__tests__/serverMock'
import { installServerMocks, setQueryAnswers } from '../../components/__tests__/serverMock'
import { resetStores } from '../../replica/__tests__/resetStores'

const serverMocks = await installServerMocks()
const { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } =
  await import('@tanstack/react-router')
const { RetiredPlay } = await import('../RetiredPlay')
const { SyncContext } = await import('../../replica/syncContext')
const { useUnits } = await import('../../replica/units')

afterEach(resetStores)
afterAll(() => serverMocks.restore())

type Status = 'live' | 'signedOut' | 'syncing' | 'offline'

/** Where `/pilots/<id>/play` ends up. */
async function opened(
  id: string,
  status: Status = 'live',
  answers: QueryAnswers = {}
): Promise<string> {
  setQueryAnswers(answers)
  const root = createRootRoute()
  const at = (path: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component })
  const router = createRouter({
    routeTree: root.addChildren([
      at('/pilots/$id/play', () => <RetiredPlay id={id} />),
      ...['/pilots/$id', '/mechs/$id', '/starter/$kind/$id'].map(path => at(path, () => null))
    ]),
    history: createMemoryHistory({ initialEntries: [`/pilots/${id}/play`] })
  })
  const connected = { status, canWrite: status === 'live', outdated: false }
  await act(async () => {
    render(
      <SyncContext.Provider value={connected}>
        <RouterProvider router={router as never} />
      </SyncContext.Provider>
    )
  })
  const { pathname } = router.state.location
  cleanup()
  return pathname
}

describe('an old link to a pilot’s Play', () => {
  test('opens the pilot’s sheet', async () => {
    useUnits.setState({ pilots: [pilotFixture({ id: 'p1' })] })
    expect(await opened('p1')).toBe('/pilots/p1')
  })

  test('with a mech’s id opens its pilot’s sheet, or its own with no pilot', async () => {
    useUnits.setState({
      mechs: [mechFixture({ id: 'm1' }), mechFixture({ id: 'm2' })],
      softLinks: [
        {
          id: 'l1',
          type: 'mech-to-pilot',
          from: { type: 'mech', id: 'm1' },
          to: { type: 'pilot', id: 'p1' }
        } as never
      ]
    })
    expect(await opened('m1')).toBe('/pilots/p1')
    expect(await opened('m2')).toBe('/mechs/m2')
  })

  test('with a book pilot’s id opens their Starter Kit page, signed out too', async () => {
    expect(await opened('starter-pilot-bonesaw', 'signedOut')).toBe(
      '/starter/pilot/starter-pilot-bonesaw'
    )
  })

  test('one this browser does not hold is asked of the server first', async () => {
    expect(await opened('x1', 'syncing')).toBe('/pilots/x1/play')
    expect(await opened('x1', 'live', { 'entities.locate': undefined })).toBe('/pilots/x1/play')
    expect(await opened('x1', 'live', { 'entities.locate': { id: 'm9', mayEdit: true } })).toBe(
      '/mechs/m9'
    )
    // Nobody's mech: the pilot's sheet finds a crewmate's, or says there is none.
    expect(await opened('x1', 'live', { 'entities.locate': null })).toBe('/pilots/x1')
    expect(await opened('x1', 'signedOut')).toBe('/pilots/x1')
  })
})
