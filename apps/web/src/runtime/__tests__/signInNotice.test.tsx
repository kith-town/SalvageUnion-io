/**
 * A sign-in that did not finish (`lib/auth/signInFailed.ts`): the Worker's
 * mark becomes one notice in the document's toaster, on an app route (whose
 * root places it with `ToasterMount`) and on a reference page (`../signInNoticeDrawn.ts`),
 * and is taken away, so a reload says nothing.
 */

import { afterAll, afterEach, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, cleanup, render, screen } from '@testing-library/react'
import { ToasterMount } from '../../components/containers/Toaster'
import { toast as toasts } from '../../components/containers/toast'
import { signInFailed, takeSignInFailed } from '../../lib/auth/signInFailed'
import { SIGN_IN_AWAY, SIGN_IN_FAILED } from '../../lib/auth/signInMark'
import { saySignInNotice } from '../signInNotice'
import { drawSignInNotice } from '../signInNoticeDrawn'

const NOTICE = 'Sign-in did not finish. Try again.'
const regions = () => document.body.querySelectorAll('st-toaster')
/**
 * The page's cookies as a browser keeps them: one per name, and `Max-Age=0`
 * takes one away. happy-dom has no address to match `Path=/` against.
 */
const jar = new Map<string, string>()
Object.defineProperty(document, 'cookie', {
  configurable: true,
  get: () => [...jar].map(([name, value]) => `${name}=${value}`).join('; '),
  set: (line: string) => {
    const [pair = '', ...attrs] = line.split('; ')
    const [name = '', value = ''] = pair.split('=')
    if (attrs.includes('Max-Age=0')) jar.delete(name)
    else jar.set(name, value)
  }
})
afterAll(() => {
  // The document's own `cookie` again, for the files that share this document.
  Reflect.deleteProperty(document, 'cookie')
})
const mark = (which = SIGN_IN_FAILED) => {
  const [name = '', value = ''] = which.split('=')
  jar.set(name, value)
}
const settle = () => act(async () => new Promise<void>(done => setTimeout(done, 50)))

afterEach(async () => {
  // The notice outlasts its test (8s): the toaster, still drawn, takes it down
  // before the next file's toasts share the toaster with it.
  toasts.dismiss()
  await act(async () => new Promise<void>(done => setTimeout(done, 400)))
  cleanup()
  takeSignInFailed()
})

describe('the mark', () => {
  test('is spelled the same where the page script names it without importing it', () => {
    const script = readFileSync(join(import.meta.dir, '../islands.client.ts'), 'utf8')
    for (const mark of [SIGN_IN_FAILED, SIGN_IN_AWAY])
      expect(script).toContain(`document.cookie.includes('${mark}')`)
  })

  test('is read among other cookies, once', () => {
    const doc = { cookie: `theme=dark; ${SIGN_IN_FAILED}; other=1` }
    expect(signInFailed(doc)).toBe('failed')
    expect(takeSignInFailed(doc)).toBe('failed')
    // What the page writes to take it away.
    expect(doc.cookie).toBe('su_sign_in=; Path=/; Max-Age=0')
  })

  test('is not there after a sign-in that finished, or one never tried', () => {
    expect(signInFailed({ cookie: '' })).toBeNull()
    expect(signInFailed({ cookie: 'su_sign_in=; su_session=abc' })).toBeNull()
    expect(takeSignInFailed({ cookie: 'x_su_sign_in=failed' })).toBeNull()
  })
})

describe('the notice', () => {
  test("an app route says it in the document's one toaster, and takes the mark away", async () => {
    mark()
    render(<ToasterMount />)
    // Not under `act`: the notice is said until the page shows it.
    const said = saySignInNotice()
    const notice = await screen.findByText(NOTICE)
    await said
    // A failed act is `toast.error` (K8).
    expect(notice.closest('[part="toast"]')?.getAttribute('data-tone')).toBe('danger')
    expect(regions()).toHaveLength(1)
    expect(signInFailed()).toBeNull()
  })

  test('Kith.town away, it says that instead', async () => {
    mark(SIGN_IN_AWAY)
    render(<ToasterMount />)
    saySignInNotice()
    expect(await screen.findByText(/Kith\.town isn’t answering/)).toBeTruthy()
    expect(signInFailed()).toBeNull()
  })

  test('with no mark, it says nothing', async () => {
    render(<ToasterMount />)
    saySignInNotice()
    await settle()
    expect(screen.queryByText(NOTICE)).toBeNull()
  })

  test('a reference page draws a toaster for it, the one the page has', async () => {
    mark()
    // The toaster is drawn under `act`; the notice is then said until it shows.
    let takeDown: () => void = () => undefined
    await act(async () => {
      takeDown = drawSignInNotice()
      await Promise.resolve()
    })
    expect(await screen.findByText(NOTICE)).toBeTruthy()
    expect(regions()).toHaveLength(1)
    expect(signInFailed()).toBeNull()
    // Its mount would otherwise stay the document's first for every later file.
    toasts.dismiss()
    await settle()
    act(takeDown)
  })
})
