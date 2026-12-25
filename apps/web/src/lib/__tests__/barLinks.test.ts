import { expect, test } from 'bun:test'
import { inNoArea } from '../barLinks'

test('the app’s pages about the site or the person light no area; its tools do', () => {
  expect(['/feedback', '/feedback/', '/account', '/account/'].map(inNoArea)).toEqual([
    true,
    true,
    true,
    true
  ])
  expect(['/', '/build/', '/campaigns/'].map(inNoArea)).toEqual([false, false, false])
})
