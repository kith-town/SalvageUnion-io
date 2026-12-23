import { describe, expect, test } from 'bun:test'
import { homebrewPatternsUrl } from '../endpoint'
import { fetchHomebrewPatterns, homebrewHref, homebrewItem, homebrewItems } from '../homebrew'

const BODY = {
  id: 'pat-tow-rig',
  schemaVersion: 1,
  name: 'Tow Rig',
  chassisRef: 'mule',
  systems: [],
  modules: [],
  cargoLots: [],
  createdAt: '2026-10-22T00:00:00.000Z'
}
const ROW = { appId: 'pat-tow-rig', body: BODY, madeBy: 'Rosa', sharedAt: 1 }

describe('a homebrew row', () => {
  test('parses with its chassis, and opens its public page in the app', () => {
    const item = homebrewItem(ROW)
    expect(item?.chassis.name).toBe('Mule')
    expect(item?.madeBy).toBe('Rosa')
    expect(item && homebrewHref(item)).toBe('/build/p/pattern/pat-tow-rig')
  })

  test('an unparseable body or an unknown chassis is left out', () => {
    expect(homebrewItem({ ...ROW, body: { name: 7 } })).toBeNull()
    expect(homebrewItem({ ...ROW, body: { ...BODY, chassisRef: 'no-such' } })).toBeNull()
    expect(homebrewItems([ROW, { ...ROW, appId: 'bad', body: null }]).map(i => i.appId)).toEqual([
      'pat-tow-rig'
    ])
  })
})

describe('reading the Worker', () => {
  test('asks for every pattern, or one chassis’s', async () => {
    const asked: string[] = []
    const fake = (async (url: string) => {
      asked.push(url)
      return new Response(JSON.stringify([ROW]))
    }) as unknown as typeof fetch
    expect(await fetchHomebrewPatterns(undefined, fake)).toEqual([ROW])
    await fetchHomebrewPatterns('mule', fake)
    expect(asked).toEqual([homebrewPatternsUrl(), '/homebrew/patterns.json?chassis=mule'])
  })

  test('a failed read throws', async () => {
    const fake = (async () => new Response('', { status: 503 })) as unknown as typeof fetch
    await expect(fetchHomebrewPatterns(undefined, fake)).rejects.toThrow('homebrew 503')
  })
})
