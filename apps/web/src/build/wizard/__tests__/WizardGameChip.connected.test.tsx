import { afterAll, describe, expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'

/**
 * A wizard started for a Game (`?game=<id>`, ADR-052 §3) names it on its
 * head: the relation chip `GAME | <name>` (C11), its value the way to the
 * Game's page in Play. Queries are answered by name (`serverMock.ts`).
 */

import {
  installServerMocks,
  queryCalls,
  setQueryAnswers
} from '../../../components/__tests__/serverMock'

const serverMocks = await installServerMocks({ router: true })

const { WizardGameChip } = await import('../WizardGameChip')
const { SyncProvider } = await import('../../../replica/SyncProvider')

const wrap = () =>
  render(
    <SyncProvider>
      <WizardGameChip gameId="g1" />
    </SyncProvider>
  )

describe("a wizard's Campaign chip", () => {
  test('reads GAME | the name, and links to the Campaign’s page in Play', () => {
    setQueryAnswers({ 'games.get': { _id: 'g1', name: 'Rust Run' } })
    wrap()
    expect(screen.getByText('Campaign')).toBeTruthy()
    const link = screen.getByText('Rust Run').closest('a')
    expect(link?.getAttribute('href')).toMatch(/\/campaigns\/g1$/)
    expect(queryCalls()).toEqual([{ name: 'games.get', args: { gameId: 'g1' } }])
  })

  test('shows nothing while the Campaign loads, or for a Campaign the player cannot see', () => {
    setQueryAnswers({ 'games.get': undefined })
    const loading = wrap().container
    expect(loading.textContent).toBe('')
    setQueryAnswers({ 'games.get': null })
    const hidden = wrap().container
    expect(hidden.textContent).toBe('')
  })
})

afterAll(serverMocks.restore)
