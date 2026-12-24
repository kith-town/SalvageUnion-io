import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'

/**
 * The Game's invite URL, on the Game page: "Copy link" and "New
 * link".
 *
 * What these pin: the link is read as the panel opens (`invites.link`) and on
 * show as text (r8 C7); copying puts that whole URL on the clipboard; a phone
 * shares it; resetting asks `invites.reset` and shows the new link; and a
 * signed-out viewer, who has no link to copy, sees nothing.
 */

import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'
import { pageOrigin } from '../../../lib/site'
import { RoomDeclined } from '../../../replica/roomSocket'

let authed = true
let refusal: string | null = null
const mutations: { name: string; args: unknown }[] = []

const serverMocks = await installServerMocks({
  authReact: { useSession: () => ({ isAuthenticated: authed, isLoading: false }) },
  call: (name, args) => {
    mutations.push({ name, args })
    if (refusal !== null) throw new RoomDeclined(refusal)
    return 'TOKEN0123456789A'
  }
})

const { InviteButton, InviteLink, NewLinkDialog } = await import('../CopyInviteLink')
const { SyncProvider } = await import('../../../replica/SyncProvider')
const { resetSync } = await import('../../../replica/sync')

const copied: string[] = []

beforeEach(() => {
  authed = true
  refusal = null
  mutations.length = 0
  copied.length = 0
  setQueryAnswers({})
})

afterAll(() => {
  resetSync()
  serverMocks.restore()
})

const URL = `${pageOrigin()}/campaigns/invite/TOKEN0123456789A`

async function renderPanel(
  writer: (text: Promise<string>) => Promise<void> = async text => {
    copied.push(await text)
  },
  share?: (data: ShareData) => Promise<void>
): Promise<HTMLElement> {
  let container: HTMLElement | undefined
  await act(async () => {
    container = render(
      <SyncProvider>
        <InviteLink gameId={'g1' as never} clipboardWriter={writer} share={share} />
      </SyncProvider>
    ).container
  })
  if (container === undefined) throw new Error('nothing rendered')
  return container
}

describe('the invite link', () => {
  test('is on show as text, read once as the panel opens', async () => {
    await renderPanel()
    expect(screen.getByText(URL)).toBeTruthy()
    expect(mutations).toEqual([{ name: 'invites.link', args: { gameId: 'g1' } }])
  })

  test('a Campaign with no invite just now says why, with nothing to copy', async () => {
    refusal = 'This Campaign isn’t taking new players on Kith.town.'
    await renderPanel()
    expect(screen.getByText(refusal)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull()
  })

  test('Copy puts the whole URL on the clipboard, asking nothing more', async () => {
    await renderPanel()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
    })
    expect(copied).toEqual([URL])
    expect(mutations).toHaveLength(1)
  })

  // r8 C7 (SB8-21): when the clipboard refuses, the link is already there to select.
  test('when the clipboard refuses, the link stays on show to select', async () => {
    await renderPanel(async () => {
      throw new Error('no clipboard')
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
    })
    expect(screen.getByText(URL)).toBeTruthy()
  })

  test('a phone shares it; a desktop is offered no Share', async () => {
    const shared: ShareData[] = []
    await renderPanel(undefined, async data => {
      shared.push(data)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share invite link' }))
    })
    expect(shared).toEqual([{ url: URL }])
    cleanup()
    await renderPanel()
    expect(screen.queryByRole('button', { name: 'Share invite link' })).toBeNull()
  })

  test('is not offered to somebody who is not signed in', async () => {
    authed = false
    const container = await renderPanel()
    expect(container.textContent).toBe('')
  })
})

describe('Invite', () => {
  test('holds the link behind one button, asked for only once it is opened', async () => {
    await act(async () => {
      render(
        <SyncProvider>
          <InviteButton gameId="g1" gameName="Rust Road" />
        </SyncProvider>
      )
    })
    expect(mutations).toEqual([])
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Invite' }))
    })
    const dialog = within(screen.getByRole('dialog', { name: 'Invite to Rust Road' }))
    expect(dialog.getByText(URL)).toBeTruthy()
    expect(dialog.getByRole('button', { name: 'Copy link' })).toBeTruthy()
  })
})

describe('New link', () => {
  const closed: boolean[] = []
  async function openConfirm() {
    closed.length = 0
    await act(async () => {
      render(
        <SyncProvider>
          <NewLinkDialog gameId="g1" open onOpenChange={open => closed.push(open)} />
        </SyncProvider>
      )
    })
    return within(screen.getByRole('alertdialog', { name: 'Make a new invite link?' }))
  }

  test('asks before resetting, and Cancel resets nothing', async () => {
    const dialog = await openConfirm()
    await act(async () => {
      fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
    })
    expect(mutations).toEqual([])
    expect(closed).toEqual([false])
  })

  test('confirming asks the server for a new link for this Campaign', async () => {
    const dialog = await openConfirm()
    await act(async () => {
      fireEvent.click(dialog.getByRole('button', { name: 'New link' }))
    })
    expect(mutations).toEqual([{ name: 'invites.reset', args: { gameId: 'g1' } }])
  })
})
