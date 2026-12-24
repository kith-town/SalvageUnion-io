/**
 * The Game's invite, the Mediator's, on the Game page: **Invite** opens the
 * link itself as text, with "Copy link" and, on a phone, "Share invite link"
 * (r8 C7). "New invite link…" (`NewLinkDialog`) is in The Game's ⋯ menu.
 *
 * Copying hands out the Game's one URL (`invites.link`); pressing it again
 * copies the same one. Where the clipboard refuses, the link is on show to
 * select and copy by hand (r5 C15, SB8-21). Resetting mints a new URL (`invites.reset`), and the
 * old one stops working, after a confirm.
 *
 * Connected only. The link comes from the server of record, so a signed-out or
 * offline viewer has nothing to copy and sees no button.
 */

import { Link2 } from 'lucide-react'
import type { CSSProperties } from 'react'
import { useEffect, useState } from 'react'
import { ConfirmDialog, CopiedIcon, CopiedStatus, useCopied } from '../../components/app'
import { Button, ModalShell, Text, toast, tokens } from '../../components/index'
import { failureMessage, useServerAction } from '../../lib/connection/useServerAction'
import { inviteUrl } from '../../lib/games/inviteLink'
import { playGamesCopy } from '../../messages/play-games'
import { useGamesCall } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'

type CopyInviteLinkProps = {
  gameId: string
  /** Injectable clipboard writer for testing. Takes the URL as a promise. */
  clipboardWriter?: (text: Promise<string>) => Promise<void>
}

/**
 * WebKit (Safari and every iOS browser) allows a clipboard write only inside
 * the user's gesture, and the invite token arrives over the room's socket after
 * it has expired. So the clipboard gets a promise inside the gesture
 * (`ClipboardItem` accepts one); engines without it fall back to `writeText`.
 */
async function writeClipboardPromise(text: Promise<string>): Promise<void> {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    const blob = text.then(t => new Blob([t], { type: 'text/plain' }))
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })])
    return
  }
  await navigator.clipboard.writeText(await text)
}

/** Copy and Share: one row under the link, wrapping on a phone. */
const ACTIONS = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[8]
} satisfies CSSProperties

/** What the dialog holds, a line under a line. */
const LINK = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[12]
} satisfies CSSProperties

/**
 * A device's share sheet, where it has one worth opening: a touch screen's
 * (as a reference page's SHARE, `lib/sharePage.ts`); a desktop copies.
 */
function shareSheet(): ((data: ShareData) => Promise<void>) | undefined {
  const coarse = globalThis.matchMedia?.('(pointer:coarse)').matches ?? false
  return coarse && typeof navigator.share === 'function' ? data => navigator.share(data) : undefined
}

type InviteLinkProps = CopyInviteLinkProps & {
  /** Injectable share sheet for testing; the device's own otherwise. */
  share?: ((data: ShareData) => Promise<void>) | undefined
}

/**
 * The invite link on show, with Copy beside it and Share on a phone
 * (r8 C7, SB8-21): where the clipboard refuses, the link is already there to
 * select. It is read as the dialog opens (`invites.link`), so a new link is
 * the one it shows.
 */
function ConnectedInviteLink({
  gameId,
  clipboardWriter = writeClipboardPromise,
  share = shareSheet()
}: InviteLinkProps) {
  const link = useGamesCall('invites.link')
  const [url, setUrl] = useState<string | null>(null)
  /** Why there is no link: a linked Campaign may have none just now. */
  const [why, setWhy] = useState<string | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per Game; `link` is a fresh closure each render
  useEffect(() => {
    let live = true
    link({ gameId }).then(
      token => {
        if (live) setUrl(inviteUrl(token))
      },
      error => {
        if (live) setWhy(failureMessage(error, playGamesCopy('inviteLinkUnread')))
      }
    )
    return () => {
      live = false
    }
  }, [gameId])
  // Inside the press, as WebKit's gesture needs: the URL on show, else fetched.
  const copyLink = useServerAction(
    () =>
      clipboardWriter(
        url !== null ? Promise.resolve(url) : link({ gameId }).then(t => inviteUrl(t))
      ),
    { failure: playGamesCopy('inviteLinkCopyFailed'), toastId: 'invite-link-copy', reads: true }
  )

  // Copied is the control's own Check swap and a polite status, never a toast
  // (chrome K5); a failure still toasts, from `useServerAction`.
  const { copied, flash } = useCopied()

  async function copy(): Promise<void> {
    const result = await copyLink.run()
    if (result.ok) flash()
  }

  if (url === null && why !== null) return <Text>{why}</Text>
  return (
    <>
      {/* The link in its own framed well, selected whole; a beat of "…" until it is read. */}
      <p className="su-play-invite__url" aria-busy={url === null || undefined}>
        {url ?? '…'}
      </p>
      <div style={ACTIONS}>
        <Button
          variant="primary"
          size="compact"
          disabled={copyLink.pending}
          onClick={() => void copy()}
        >
          <CopiedIcon
            copied={copied}
            size="compact"
            icon={<Link2 aria-hidden="true" size={tokens.iconSize.compact} />}
          />
          {playGamesCopy('copyInviteLink')}
        </Button>
        <CopiedStatus copied={copied} />
        {share !== undefined && url !== null && (
          <Button
            size="compact"
            onClick={() =>
              // Closing the sheet unshared is no failure.
              void share({ url }).catch(() => undefined)
            }
          >
            {playGamesCopy('shareInviteLink')}
          </Button>
        )}
      </div>
    </>
  )
}

/** The Mediator's invite link: on show, Copy, and Share on a phone. Connected only. */
export function InviteLink(props: InviteLinkProps) {
  const { status } = useSync()
  if (status !== 'live') return null
  return <ConnectedInviteLink {...props} />
}

/** The one way in for new players: a button that opens the link to send them. */
export function InviteButton({ gameId, gameName }: { gameId: string; gameName: string }) {
  const { status } = useSync()
  const [open, setOpen] = useState(false)
  // A dropped connection shuts it: there is no link to show.
  if (status !== 'live' && open) setOpen(false)
  return (
    <>
      <Button
        variant="primary"
        size="compact"
        disabled={status !== 'live'}
        onClick={() => setOpen(true)}
      >
        {playGamesCopy('invite')}
      </Button>
      <ModalShell
        open={open}
        onOpenChange={setOpen}
        title={playGamesCopy('inviteTo', { name: gameName })}
        tone="campaign"
        width="narrow"
      >
        <div style={LINK}>
          <Text>{playGamesCopy('inviteLinkSend')}</Text>
          <InviteLink gameId={gameId} />
        </div>
      </ModalShell>
    </>
  )
}

/** "New invite link…": the old one stops working, after a confirm. */
export function NewLinkDialog({
  gameId,
  open,
  onOpenChange
}: {
  gameId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const reset = useGamesCall('invites.reset')
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      tone="caution"
      title={playGamesCopy('resetTheInviteLink')}
      body={playGamesCopy('theCurrentLinkStopsWorking')}
      confirmLabel={playGamesCopy('resetLink')}
      pendingLabel={playGamesCopy('resetting')}
      onConfirm={async () => {
        await reset({ gameId })
        toast.success(playGamesCopy('inviteLinkResetTheOld'), { id: 'invite-link-reset' })
      }}
    />
  )
}
