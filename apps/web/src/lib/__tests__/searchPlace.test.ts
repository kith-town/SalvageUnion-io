import { afterEach, describe, expect, test } from 'bun:test'
import { dropSearchPlace, keepSearchPlace, returnToSearchPlace } from '../searchPlace'

afterEach(() => {
  dropSearchPlace()
  document.body.innerHTML = ''
})

const el = (id: string) => document.getElementById(id) as HTMLElement

describe('Escape from search leaves the reader where they were', () => {
  test('the focus goes back to what had it', () => {
    document.body.innerHTML = '<button id="was">x</button><input id="field">'
    el('was').focus()
    keepSearchPlace(el('field'))
    el('field').focus()
    // A second press in the field is not a new place.
    keepSearchPlace(el('field'))
    expect(returnToSearchPlace()).toBe(true)
    expect(document.activeElement).toBe(el('was'))
  })

  test('with nothing focused before, the field only lets go', () => {
    document.body.innerHTML = '<input id="field">'
    keepSearchPlace(el('field'))
    el('field').focus()
    expect(returnToSearchPlace()).toBe(true)
    expect(document.activeElement).toBe(document.body)
  })

  test('a place dropped, or never kept, takes the reader nowhere', () => {
    document.body.innerHTML = '<input id="field">'
    expect(returnToSearchPlace()).toBe(false)
    keepSearchPlace(el('field'))
    dropSearchPlace()
    expect(returnToSearchPlace()).toBe(false)
  })
})
