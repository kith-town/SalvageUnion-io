import { describe, expect, test } from 'bun:test'
import { ACCOUNT_HREF, SIGN_IN_HREF, signOutHref } from '../accountBar'
import { markSignedIn } from '../accountState'
import { appPath } from '../appBase'

describe('accountBar', () => {
  test('Sign in, Your account and Sign out are the app’s', () => {
    expect(SIGN_IN_HREF).toBe(`${appPath('/sign-in')}`)
    expect(ACCOUNT_HREF).toBe('/account/')
  })

  test('Sign out carries the page it was opened on, encoded', () => {
    expect(signOutHref('https://salvageunion.io/chassis/mule/?q=a&b=c')).toBe(
      `${appPath('/sign-out?to=https%3A%2F%2Fsalvageunion.io%2Fchassis%2Fmule%2F%3Fq%3Da%26b%3Dc')}`
    )
  })

  test('marks the document signed in, then out', () => {
    markSignedIn(document, true)
    expect(document.documentElement.hasAttribute('data-srd-signed-in')).toBe(true)
    markSignedIn(document, false)
    expect(document.documentElement.hasAttribute('data-srd-signed-in')).toBe(false)
  })
})
