/**
 * SheetFallback — what a sheet page (`/pilots/$id`, …) shows in place of a sheet
 * (`useLocatedSheet`), worded alike for every kind: still loading, not found,
 * unavailable offline, or a body this app cannot show.
 */

import type { EntityKind } from 'game-domain/entityKinds'
import type { ComponentProps } from 'react'
import { Callout, Skeleton } from '../../components/index'
import { NotFoundPanel } from '../../components/shared/RouteFallbacks'
import { buildSheetCopy } from '../../messages/build-sheet'
import { SignInControl } from '../account/SignInControl'
import { SheetSkeleton } from './SheetSkeleton'
import { useSheetInset } from './sheetInset.model'

/** The kind as the panels name it. */
const KIND_NAME: Record<EntityKind, string> = {
  pilot: 'pilot',
  mech: 'mech',
  crawler: 'crawler',
  npc: 'NPC'
}

/** The kind's own band, as its sheet wears it. */
const BAND_TONE = {
  pilot: 'pilot',
  mech: 'mech',
  crawler: 'crawler',
  npc: 'adversary'
} as const satisfies Record<EntityKind, string>

/** The same words in the page half, under the tabs. */
function InsetNote({
  title,
  message
}: Pick<ComponentProps<typeof NotFoundPanel>, 'title' | 'message'>) {
  return (
    <Callout>
      <strong>{title}</strong> {message}
    </Callout>
  )
}

export function SheetFallback({
  kind,
  status,
  back,
  signedOut = false
}: {
  kind: EntityKind
  status: 'loading' | 'missing' | 'offline' | 'unreadable'
  back?: { href: string; label: string } | undefined
  /** The visitor has no session (`useSync`), so nothing kept on an account opens. */
  signedOut?: boolean
}) {
  const name = KIND_NAME[kind]
  // On a tab of its pilot's sheet the page has its `<main>` and its name.
  const inset = useSheetInset() !== null
  const Panel = inset ? InsetNote : NotFoundPanel
  switch (status) {
    case 'loading':
      return inset ? (
        <Skeleton shape="rows" label={buildSheetCopy('theSheet')} />
      ) : (
        <SheetSkeleton />
      )
    case 'missing':
      // Signed out, nothing on an account opens, a visitor's own sheet
      // included (a lapsed session, a bookmark on another device): "may have
      // been deleted" would be wrong and alarming, so it says what would open
      // it and comes back here once signed in.
      if (signedOut) {
        return (
          <NotFoundPanel
            tone={BAND_TONE[kind]}
            title={buildSheetCopy('signInToOpenThis', { name })}
            message={buildSheetCopy('thisIsKeptOnAn', { name })}
            action={<SignInControl returnHere />}
            back={back}
          />
        )
      }
      // Styled, with an exit path: this is the most-visited surface in the
      // app, and a bare one-liner stranded the user.
      return (
        <Panel
          tone={BAND_TONE[kind]}
          title={buildSheetCopy('notFound', { name })}
          message={buildSheetCopy('thisMayHaveBeenDeleted', { name })}
          back={back}
        />
      )
    case 'offline':
      return (
        <Panel
          tone={BAND_TONE[kind]}
          title={buildSheetCopy('unavailableOffline', { name })}
          message={buildSheetCopy('thisWasNotLoadedBefore', { name })}
        />
      )
    case 'unreadable':
      return (
        <Panel
          tone={BAND_TONE[kind]}
          title={buildSheetCopy('couldNotShowThis', { name })}
          message={buildSheetCopy('thisSDataDoesntMatch', { name })}
          back={back}
        />
      )
  }
}
