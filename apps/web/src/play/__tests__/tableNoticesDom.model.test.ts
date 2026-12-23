import { afterEach, describe, expect, test } from 'bun:test'
import { focusTheActions } from '../tableNoticesDom.model'

/** Where an answered notice sends the keyboard (r5 A17, r7 A7), nothing noted in the list yet. */
describe('focusTheActions', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const LIST = '<li data-action-key="b"><button id="use">Use</button></li>'

  test('the open action’s own control, though the list comes first', () => {
    document.body.innerHTML = `${LIST}<div data-play-moment><div data-action-key="a"><button id="roll">Roll</button></div></div>`
    focusTheActions()
    expect(document.activeElement?.id).toBe('roll')
  })

  test('with none open, the first action’s Use', () => {
    document.body.innerHTML = LIST
    focusTheActions()
    expect(document.activeElement?.id).toBe('use')
  })
})
