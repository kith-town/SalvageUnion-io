import { describe, expect, it } from 'bun:test'
import { crossOrigin } from '../refusals'

describe('crossOrigin', () => {
  // A request as the Worker reads it; the test DOM's Request drops `origin`.
  const write = (origin: string | null) =>
    ({
      url: 'https://salvageunion.io/__rooms/call',
      headers: { get: (name: string) => (name === 'origin' ? origin : null) }
    }) as unknown as Request

  it("takes this site's own pages, and refuses any other or none", () => {
    expect(crossOrigin(write('https://salvageunion.io'))).toBe(false)
    expect(crossOrigin(write('https://evil.example'))).toBe(true)
    expect(crossOrigin(write('https://1442878052823470172.discordsays.com'))).toBe(true)
    expect(crossOrigin(write(null))).toBe(true)
  })
})
