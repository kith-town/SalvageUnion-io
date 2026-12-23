import { afterEach, describe, expect, test } from 'bun:test'
import { ACCOUNT_HINT_KEY, readAccountHint, STORED_SESSION_KEY } from '../accountHint'
import { ACCOUNT_HINT_SCRIPT, ACCOUNT_NAME_PROPERTY } from '../accountHintScript'
import { SESSION_ATTRIBUTE, SIGNED_IN_ATTRIBUTE } from '../accountState'

const root = document.documentElement

/** Runs the head's script over what this browser keeps, and says what it drew. */
function drawn(session: string | null, hint: string | null): { shown: boolean; name: string } {
  if (session !== null) localStorage.setItem(STORED_SESSION_KEY, session)
  if (hint !== null) localStorage.setItem(ACCOUNT_HINT_KEY, hint)
  new Function(ACCOUNT_HINT_SCRIPT)()
  return {
    shown: root.hasAttribute(SIGNED_IN_ATTRIBUTE),
    name: root.style.getPropertyValue(ACCOUNT_NAME_PROPERTY)
  }
}

afterEach(() => {
  localStorage.removeItem(STORED_SESSION_KEY)
  localStorage.removeItem(ACCOUNT_HINT_KEY)
  root.removeAttribute(SIGNED_IN_ATTRIBUTE)
  root.removeAttribute(SESSION_ATTRIBUTE)
  root.style.removeProperty(ACCOUNT_NAME_PROPERTY)
})

describe('the account hint, read before the first paint', () => {
  test.each([
    ['nobody signed in', null, null],
    ['a hint with no session', null, '{"name":"Ash","avatarUrl":null}'],
    ['a session with no hint', 's', null],
    ['a malformed hint', 's', '{nope'],
    ['a hint that is no object', 's', '"Ash"'],
    ['a named account', 's', '{"name":"Ash","avatarUrl":null}'],
    ['an account with no name', 's', '{"name":null,"avatarUrl":null}']
  ])('%s: it answers as readAccountHint does', (_case, session, hint) => {
    expect(drawn(session, hint).shown).toBe(readAccountHint(localStorage) !== null)
  })

  test('a stored session is marked, its account named yet or not', () => {
    drawn(null, '{"name":"Ash","avatarUrl":null}')
    expect(root.hasAttribute(SESSION_ATTRIBUTE)).toBe(false)
    drawn('s', null)
    expect(root.hasAttribute(SESSION_ATTRIBUTE)).toBe(true)
  })

  test('the name is a quoted CSS string, whatever it holds', () => {
    expect(drawn('s', JSON.stringify({ name: 'Ash' })).name).toBe('"Ash"')
    expect(drawn('s', JSON.stringify({ name: 'A"sh\\ \n' })).name).toBe('"A\\22 sh\\5c  \\a "')
    expect(drawn('s', JSON.stringify({ name: '' })).name).toBe('"Account"')
  })
})
