/**
 * Homebrew on the SRD (ADR-061): a chassis page's Homebrew tab lists that
 * chassis's shared patterns; `/homebrew/`, every one.
 * Either way the patterns are one Ledger, a line each.
 */

import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { act, cleanup, render, screen } from '@testing-library/react'
import { HomebrewIsland } from '../HomebrewIsland'

const body = (id: string, name: string, chassisRef: string) => ({
  id,
  schemaVersion: 1,
  name,
  chassisRef,
  systems: [],
  modules: [],
  cargoLots: [],
  createdAt: '2026-10-22T00:00:00.000Z'
})
const ROWS = [
  { appId: 'pat-a', body: body('pat-a', 'Tow Rig', 'mule'), madeBy: 'Rosa', sharedAt: 2 },
  { appId: 'pat-b', body: body('pat-b', 'Hauler Plus', 'mule'), madeBy: 'Ash', sharedAt: 1 }
]

let fetchSpy: ReturnType<typeof spyOn> | undefined
function answer(response: () => Response) {
  const asked: string[] = []
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation((async (url: string) => {
    asked.push(url)
    return response()
  }) as typeof fetch)
  return asked
}

afterEach(() => {
  cleanup()
  fetchSpy?.mockRestore()
})

async function settle() {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

describe('on a chassis page', () => {
  test('its Homebrew tab lists that chassis’s, said not to be the book’s', async () => {
    const asked = answer(() => new Response(JSON.stringify(ROWS)))
    render(<HomebrewIsland chassisRef="mule" />)
    await settle()
    expect(asked).toEqual(['/homebrew/patterns.json?chassis=mule'])
    expect(screen.getByText(/Not from the book/)).toBeTruthy()
    const links = screen.getAllByRole('link').map(a => a.getAttribute('href'))
    expect(links).toEqual(['/build/p/pattern/pat-a', '/build/p/pattern/pat-b'])
    // One Ledger, a line a pattern, all of them at every width.
    expect(screen.getAllByRole('table')).toHaveLength(1)
    expect(document.querySelectorAll('tbody tr')).toHaveLength(2)
    expect(screen.queryByRole('link', { name: /show all/i })).toBeNull()
  })

  test('with none shared it says so, and leads to every chassis’s (RR2-17)', async () => {
    answer(() => new Response('[]'))
    render(<HomebrewIsland chassisRef="mule" />)
    await settle()
    expect(screen.getByText(/No player has shared a pattern for this chassis yet\./)).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Every chassis’s Homebrew' }).getAttribute('href')
    ).toBe('/homebrew/')
  })
})

describe('on the Homebrew page', () => {
  test('lists every one', async () => {
    const asked = answer(() => new Response(JSON.stringify(ROWS)))
    render(<HomebrewIsland />)
    await settle()
    expect(asked).toEqual(['/homebrew/patterns.json'])
    // Each pattern's name opens it, and its row says who made it.
    const links = screen.getAllByRole('link').map(a => a.getAttribute('href'))
    expect(document.querySelector('tbody')?.textContent).toContain('Rosa')
    expect(links).toEqual(['/build/p/pattern/pat-a', '/build/p/pattern/pat-b'])
  })

  test('a failed read says so', async () => {
    answer(() => new Response('', { status: 503 }))
    render(<HomebrewIsland />)
    await settle()
    expect(screen.getByText('Homebrew did not load. Try again later.')).toBeTruthy()
  })
})
