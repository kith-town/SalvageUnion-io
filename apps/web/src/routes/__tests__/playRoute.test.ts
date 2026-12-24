/**
 * The Campaigns' routes stay put, at their own root on the site
 * (`/campaigns/…`), and the addresses Play had open the page that holds the
 * same characters: Mediate the Campaign, a pilot's Play their sheet
 * (`RetiredPlay`, `play/__tests__/RetiredPlay.test.tsx`).
 */

import { describe, expect, test } from 'bun:test'
import { Route as PlayLanding } from '../campaigns/index'
import { land } from './landOn'

describe('the Campaigns routes', () => {
  test('the landing has a page title', async () => {
    expect((await PlayLanding.options.head?.({} as never))?.meta).toEqual([
      { title: 'Campaigns · SalvageUnion.io' }
    ])
  })

  test('the landing and a Campaign stay put', async () => {
    expect(await land('/campaigns/')).toEqual({ pathname: '/campaigns/', leaf: '/campaigns/' })
    expect(await land('/campaigns/g1')).toEqual({
      pathname: '/campaigns/g1',
      leaf: '/campaigns/$gameId'
    })
  })

  test('on the site, the Campaigns are at their own root and Build under the base', async () => {
    expect(await land('/campaigns/g1', true)).toEqual({
      pathname: '/campaigns/g1',
      address: '/campaigns/g1',
      leaf: '/campaigns/$gameId'
    })
    expect(await land('/build/pilots/p1', true)).toEqual({
      pathname: '/pilots/p1',
      address: '/build/pilots/p1',
      leaf: '/pilots/$id'
    })
  })

  test('Mediate opens the Campaign', async () => {
    expect(await land('/campaigns/g1/mediate', true)).toEqual({
      pathname: '/campaigns/g1',
      address: '/campaigns/g1',
      leaf: '/campaigns/$gameId'
    })
  })
})
