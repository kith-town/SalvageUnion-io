import { describe, expect, test } from 'bun:test'
import { readStarterKitSearch, starterKitPath, WHOLE_CREW } from '../starterKitSearch.model'

describe('the Starter Kit’s address', () => {
  test('a link from before the Starter Kit opens on that crew’s last step', () => {
    expect(readStarterKitSearch({ copy: 'crew' })).toEqual({
      crew: 'starter-set',
      who: WHOLE_CREW,
      step: 3
    })
    expect(readStarterKitSearch({ copy: 'quickstart' }).crew).toBe('quickstart')
  })

  test('a pick that names nothing is dropped, and no step outruns its picks', () => {
    expect(readStarterKitSearch({ crew: 'nobody', who: WHOLE_CREW, step: 3 })).toEqual({})
    expect(readStarterKitSearch({ step: 3 })).toEqual({})
    // A Pilot of the other crew.
    expect(
      readStarterKitSearch({ crew: 'quickstart', who: 'starter-pilot-bonesaw', step: 3 })
    ).toEqual({ crew: 'quickstart', step: 2 })
  })

  test('it reads back what it wrote', () => {
    const search = { crew: 'starter-set', who: 'starter-pilot-bonesaw', step: 3 } as const
    const path = starterKitPath(search)
    expect(path).toBe('/starter?crew=starter-set&who=starter-pilot-bonesaw&step=3')
    const params = Object.fromEntries(new URL(path, 'https://x.test').searchParams)
    expect(readStarterKitSearch(params)).toEqual(search)
    expect(starterKitPath({})).toBe('/starter')
  })
})
