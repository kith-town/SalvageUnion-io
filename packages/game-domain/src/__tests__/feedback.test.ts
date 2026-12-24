import { describe, expect, test } from 'bun:test'
import { pagePath } from '../feedback'

describe('the page the email of a note names', () => {
  test.each([
    ['/chassis/mule/', '/chassis/mule/'],
    ['/search/?q=secret', '/search/'],
    ['/patterns/', '/patterns/'],
    ['/build/', '/build/'],
    ['/build', '/build/'],
    ['/build/pilots/4facf400-e481-4380-b913-30c6ceb28a94/play', '/build/pilots/'],
    ['/build/games/invite/JZVCQ5TDDD8Q3PZ4', '/build/'],
    ['/campaigns/invite/JZVCQ5TDDD8Q3PZ4', '/campaigns/'],
    ['/campaigns/55d89660-ac5d-4cd8-8e6b-27bd3a14c4a9/prep', '/campaigns/'],
    ['/join/JZVCQ5TDDD8Q3PZ4', '/join/'],
    ['/s/abc123', '/s/']
  ])('%s is named %s', (sent, named) => {
    expect(pagePath(sent)).toBe(named)
  })

  test('anything but a site path is dropped', () => {
    expect(pagePath(undefined)).toBeNull()
    expect(pagePath('https://x/')).toBeNull()
    expect(pagePath('/a b/')).toBeNull()
  })
})
