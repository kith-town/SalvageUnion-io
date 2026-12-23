import { expect, test } from 'bun:test'
import type { Pilot } from 'game-domain/schemas/pilot'
import { pilotFixture } from '../../components/__tests__/fixtures'
import { rerollTraits } from '../unitStats.model'

test('the re-rolls are the traits written; one a stored pilot never had is none', () => {
  const pilot = pilotFixture({ id: 'p', motto: 'Onward', keepsake: ' ', background: 'Miner' })
  expect(rerollTraits(pilot)).toEqual(['motto', 'background'])
  const { background: _before, ...old } = pilot
  expect(rerollTraits(old as Pilot)).toEqual(['motto'])
})
