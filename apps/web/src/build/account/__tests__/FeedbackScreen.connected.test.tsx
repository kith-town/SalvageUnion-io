import { afterAll, afterEach, describe, expect, test } from 'bun:test'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * `/feedback/`, linked from every page's foot: signed out it asks for sign-in;
 * signed in it says where the note goes before anybody types, holds a note too
 * short to act on, and files the rest with the page it came from.
 */

import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'
import {
  accountApiStub,
  accountFailures,
  accountWrites,
  resetAccountApi
} from '../../../lib/account/__tests__/accountApiStub'

let authed = true
let settling = false

// Module scope, before the imports below (see `serverMock.ts`).
const serverMocks = await installServerMocks({
  authReact: { useSession: () => ({ isAuthenticated: authed, isLoading: settling }) },
  also: { '../../lib/account/accountApi': accountApiStub }
})

const { FeedbackScreen } = await import('../FeedbackScreen')
const { SyncProvider } = await import('../../../replica/SyncProvider')

/** The browser's online flag, which picks live or offline. */
function setOnline(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', { value, configurable: true })
}

/** The address the tests start on, and happy-dom's way to another. */
const BLANK = window.location.href
const setURL = (url: string) =>
  (window as unknown as { happyDOM: { setURL: (to: string) => void } }).happyDOM.setURL(url)

function show() {
  setQueryAnswers({})
  return render(
    <SyncProvider>
      <FeedbackScreen />
    </SyncProvider>
  )
}

afterEach(() => {
  authed = true
  settling = false
  setOnline(true)
  resetAccountApi()
})
afterAll(() => serverMocks.restore())

const type = (text: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: 'Your idea' }), { target: { value: text } })
const send = () => fireEvent.click(screen.getByRole('button', { name: 'Send' }))

describe('Suggest or report', () => {
  test('signed out, it asks for sign-in and offers no box', () => {
    authed = false
    show()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  test('says where the note goes before anybody types', () => {
    show()
    expect(screen.getByText(/If you want an answer, tell me how to reach you\./)).toBeTruthy()
  })

  test('a note too short is held, never sent', () => {
    show()
    type('Hi')
    send()
    expect(screen.getByText(/characters, please\./)).toBeTruthy()
    expect(accountWrites).toEqual([])
  })

  test('a note is sent, thanked for, and the box cleared', async () => {
    show()
    type('More paint colours for Mechs')
    send()
    await waitFor(() => expect(screen.getByText(/Thanks! Sent\./)).toBeTruthy())
    expect(accountWrites).toEqual([
      {
        name: 'submitFeedback',
        args: {
          kind: 'suggestion',
          text: 'More paint colours for Mechs',
          page: window.location.pathname
        }
      }
    ])
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('')
  })

  test('a note that fails keeps its words', async () => {
    accountFailures.submitFeedback = new Error('unreachable')
    show()
    type('More paint colours for Mechs')
    send()
    await waitFor(() =>
      expect(screen.getByText('Your note could not be sent. Try again.')).toBeTruthy()
    )
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      'More paint colours for Mechs'
    )
  })

  test('until the session is known it asks nobody to sign in', () => {
    authed = false
    settling = true
    show()
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull()
  })

  test('a connection lost half way keeps the words and holds Send', () => {
    show()
    type('More paint colours for Mechs')
    setOnline(false)
    fireEvent(window, new Event('offline'))
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      'More paint colours for Mechs'
    )
    expect((screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(true)
    expect(
      screen.getByText(/Can’t reach your account\. Try again when you’re online\./)
    ).toBeTruthy()
  })

  test.each([
    ['?from=%2Fchassis%2Fmule%2F', '/chassis/mule/'],
    ['?from=https%3A%2F%2Felsewhere.example%2Fx', '/feedback/'],
    ['?from=%2Ffeedback%2F', '/feedback/']
  ])('the page carried through sign-in (%s) is the one filed', async (query, page) => {
    setURL(`https://salvageunion.io/feedback/${query}`)
    show()
    type('More paint colours for Mechs')
    send()
    await waitFor(() => expect(accountWrites.length).toBe(1))
    expect(accountWrites[0]?.args).toMatchObject({ page })
    setURL(BLANK)
  })
})
