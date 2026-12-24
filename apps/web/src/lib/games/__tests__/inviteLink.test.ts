import { describe, expect, test } from 'bun:test'
import { invitePath } from 'game-domain/entityKinds'
import { inviteTokenFrom, inviteUrl } from '../inviteLink'

/** What the Play hub's Join accepts: an invite link, or its token alone. */

describe('inviteTokenFrom', () => {
  test('a whole link, from any origin, with or without a trailing slash or query', () => {
    expect(inviteTokenFrom('https://salvageunion.io/campaigns/invite/AB12CD34EF56')).toBe(
      'AB12CD34EF56'
    )
    expect(inviteTokenFrom('https://salvageunion.io/build/invite/AB12CD34EF56')).toBe(
      'AB12CD34EF56'
    )
    expect(inviteTokenFrom('  http://localhost:4321/build/invite/AB12CD34EF56/  ')).toBe(
      'AB12CD34EF56'
    )
    expect(inviteTokenFrom('https://x.test/build/invite/AB12CD34EF56?join=1')).toBe('AB12CD34EF56')
  })

  test('the token alone', () => {
    expect(inviteTokenFrom('AB12CD34EF56')).toBe('AB12CD34EF56')
    // Kith.town's, for a Campaign linked to it.
    expect(inviteTokenFrom('aB3-x_9KqLmN0pQrStUvWx')).toBe('aB3-x_9KqLmN0pQrStUvWx')
  })

  test('anything else is not an invite', () => {
    expect(inviteTokenFrom('')).toBeNull()
    expect(inviteTokenFrom('hello there')).toBeNull()
    expect(inviteTokenFrom('https://salvageunion.io/play/')).toBeNull()
    expect(inviteTokenFrom('https://x.test/invite/%E0%A4%A')).toBeNull()
  })

  test('opens the invite screen', () => {
    expect(invitePath('AB12CD34EF56')).toBe('/campaigns/invite/AB12CD34EF56')
    expect(inviteUrl('AB12CD34EF56', 'https://salvageunion.io/')).toBe(
      'https://salvageunion.io/campaigns/invite/AB12CD34EF56'
    )
  })
})
