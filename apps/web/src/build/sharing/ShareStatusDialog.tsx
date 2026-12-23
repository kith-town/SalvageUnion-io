/**
 * ShareStatusDialog — who can see it, answered where the thing stands.
 *
 * ## One control for everything a player shares
 *
 * Pilots, mechs, crawlers, built NPCs and mech patterns all open this dialog
 * from their own page's Share button, and it asks them all the same question
 * in the same words: Who can see it — Only me, My Game's crew, or Anyone with
 * the link (`ShareSettings`, `lib/sharing/visibility.ts`).
 *
 * ## Why a dialog, not a screen
 *
 * The page you are standing on IS the preview, so sharing is a status you
 * check, not a place you go: a dialog over the live page, with no second
 * rendering of the derived-stat math to disagree with what the recipient sees.
 *
 * ## One account-free way to share
 *
 * The live public page ([ADR-032](../../../../../docs/architecture/sharing.md))
 * is the only account-free way to share
 * ([ADR-036](../../../../../docs/ARCHITECTURE.md#decisions)): "Anyone with the
 * link", its link and a QR of it.
 *
 * ## The settings only mount Connected
 *
 * `ShareSettings` calls Games reads unconditionally, so it must not MOUNT
 * outside Connected — see its own header. Everywhere else the dialog says what
 * sharing needs instead of offering a control that cannot work: an anonymous
 * visitor is told it needs an account (with the sign-in control), and a
 * signed-in player without a live connection is told that.
 */

import type { CSSProperties } from 'react'
import { lazy, Suspense } from 'react'
import { ModalShell, Text, tokens } from '../../components/index'
import type { ShareKind } from '../../lib/sharing/visibility'
import { buildSharingCopy } from '../../messages/build-sharing'
import { useSync } from '../../replica/syncContext'
import { SignInControl } from '../account/SignInControl'
import { ShareSettings } from './ShareSettings'

/** A pilot's note on its mech and crawler: fetched once a pilot's dialog opens. */
const SharedSeparately = lazy(() =>
  import('./SharedSeparately').then(m => ({ default: m.SharedSeparately }))
)

type ShareStatusDialogProps = {
  kind: ShareKind
  /** The app-level id: what the public page is addressed by. */
  id: string
  /** What it is called, for the dialog's subtitle and its copy. */
  name: string
  /** A sheet's container: the Game it is in, or null on the shelf. Unused for a pattern. */
  gameId?: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Opens Move to a Campaign in this dialog's place, for a sheet in none. */
  onMove?: () => void
  /** Injectable clipboard writer for testing. */
  clipboardWriter?: (text: string) => Promise<void>
}

/** The dialog body's stack; its padding steps up at `sm` (`.su-sheet-share-body`). */
const BODY = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[20]
} satisfies CSSProperties

const SIGN_IN = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: tokens.space[12]
} satisfies CSSProperties

export function ShareStatusDialog({
  kind,
  id,
  name,
  gameId,
  open,
  onOpenChange,
  onMove,
  clipboardWriter
}: ShareStatusDialogProps) {
  const { status } = useSync()

  /** Whether `ShareSettings` MOUNTS: only Connected (see its own header). */
  const showLive = status === 'live'

  return (
    <ModalShell
      open={open}
      onOpenChange={onOpenChange}
      title={buildSharingCopy('shareStatus')}
      subtitle={name}
      description={buildSharingCopy('chooseWhoCanSee', { name })}
      width="default"
    >
      {/*
        Sections, not Boxes. ModalShell already frames this in its TitledBox,
        and a bordered Box inside it is the double framing the sheet rules
        forbid. ModalShell's body supplies no padding, so this does.
      */}
      <div className="su-sheet-share-body" style={BODY}>
        {/* Read-only is the promise that holds whichever branch renders below. */}
        <Text variant="note">{buildSharingCopy('whoeverCanSeeGetsA', { name })}</Text>

        {showLive ? (
          <ShareSettings
            kind={kind}
            appId={id}
            name={name}
            gameId={gameId}
            onMove={
              onMove &&
              (() => {
                onOpenChange(false)
                onMove()
              })
            }
            clipboardWriter={clipboardWriter}
          />
        ) : status === 'signedOut' ? (
          <section style={SIGN_IN}>
            <Text variant="note">{buildSharingCopy('sharingNeedsAnAccountThe')}</Text>
            <SignInControl />
          </section>
        ) : (
          <Text variant="note">{buildSharingCopy('sharingSettingsNeedALive')}</Text>
        )}
        {/* A pilot's share is the pilot's alone: its mech and crawler have their own (r4 E18). */}
        {open && kind === 'pilot' && (
          <Suspense fallback={null}>
            <SharedSeparately pilotId={id} gameId={gameId ?? null} />
          </Suspense>
        )}
      </div>
    </ModalShell>
  )
}
