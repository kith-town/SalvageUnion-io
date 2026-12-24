import { expect, test } from 'bun:test'
import { inNoArea } from '../barLinks'

test('the app’s page about the site lights no area; its tools do', () => {
  expect(['/feedback', '/feedback/'].map(inNoArea)).toEqual([true, true])
  expect(['/', '/build/', '/campaigns/', '/account/'].map(inNoArea)).toEqual([
    false,
    false,
    false,
    false
  ])
})
