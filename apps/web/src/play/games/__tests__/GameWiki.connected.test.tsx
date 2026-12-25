import { afterAll, describe, expect, test } from 'bun:test'
import { render, waitFor } from '@testing-library/react'
import type { WikiView } from 'kithtown/kith/core'
import { wikiViewOf } from 'kithtown/kith/core'
import { npcFixture } from '../../../components/__tests__/fixtures'
import { installServerMocks } from '../../../components/__tests__/serverMock'

/** A Campaign's Wiki tab: what is open is in the address, and nothing pressed leaves the page. */

const navigations: Record<string, unknown>[] = []
const serverMocks = await installServerMocks({
  call: () => null,
  also: {
    '@tanstack/react-router': () => ({
      useRouter: () => ({
        navigate: async (opts: Record<string, unknown>) => {
          navigations.push(opts)
        }
      })
    })
  }
})
const { GameWiki } = await import('../GameWiki')
const { npcOnWiki, wikiPath, wikiSearch } = await import('../gameWiki.model')

afterAll(() => serverMocks.restore())

type Element = HTMLElement & { to?: (view: WikiView) => string; view?: WikiView; runner?: string }

describe('a Campaign’s Wiki tab', () => {
  test('links stay on the tab, and a press goes to the same address', async () => {
    const { container } = render(<GameWiki gameId="g1" view={{ page: 'ada' }} />)
    const element = container.querySelector('st-wiki') as Element
    await waitFor(() => expect(element.view).toEqual({ page: 'ada' }))
    expect(element.runner).toBe('Mediator')
    expect(element.to?.({ page: 'rust-gate' })).toEndWith('/campaigns/g1?tab=wiki&page=rust-gate')
    element.dispatchEvent(
      new CustomEvent('st-wiki-go', {
        detail: { view: { q: 'gate' }, href: '', replace: true }
      })
    )
    expect(navigations).toEqual([
      {
        to: '/campaigns/g1',
        search: { tab: 'wiki', q: 'gate' },
        replace: true,
        resetScroll: false
      }
    ])
  })

  test('an address and the router’s search say the same view', () => {
    const view: WikiView = { page: 'ada', history: true }
    expect(wikiViewOf(wikiSearch(view))).toEqual(view)
    const query = new URLSearchParams(wikiPath('g1', view).split('?')[1])
    expect(wikiViewOf(Object.fromEntries(query))).toEqual(view)
    expect(wikiPath('g1', {})).toBe('/campaigns/g1?tab=wiki')
  })
})

describe('an NPC added to the wiki', () => {
  test('what its Mediator keeps to themselves goes in their notes', () => {
    const npc = npcFixture({
      id: 'n1',
      name: 'Doc Hale',
      position: 'Medic',
      description: 'Patches up anybody.',
      motto: 'Hold still.',
      facts: ['Sells to both sides']
    })
    const page = npcOnWiki(npc)
    expect(page).toMatchObject({
      title: 'Doc Hale',
      kind: 'npc',
      about: 'Medic: Patches up anybody.'
    })
    expect(page.gmNotes).toContain('Sells to both sides')
    expect(page.gmNotes).toContain('Hold still.')
  })
})
