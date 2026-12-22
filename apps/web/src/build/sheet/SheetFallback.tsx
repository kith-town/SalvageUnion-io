/**
 * SheetFallback — what a sheet page (`/pilots/$id`, …) shows in place of a sheet
 * (`useLocatedSheet`), worded alike for every kind: still loading, not found,
 * unavailable offline, or a body this app cannot show.
 */

import type { EntityKind } from 'game-domain/entityKinds'
import { NotFoundPanel } from '../../components/shared/RouteFallbacks'
import { buildSheetCopy } from '../../messages/build-sheet'
import { SignInControl } from '../account/SignInControl'
import { SheetSkeleton } from './SheetSkeleton'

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
  switch (status) {
    case 'loading':
      return <SheetSkeleton />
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
        <NotFoundPanel
          tone={BAND_TONE[kind]}
          title={buildSheetCopy('notFound', { name })}
          message={buildSheetCopy('thisMayHaveBeenDeleted', { name })}
          back={back}
        />
      )
    case 'offline':
      return (
        <NotFoundPanel
          tone={BAND_TONE[kind]}
          title={buildSheetCopy('unavailableOffline', { name })}
          message={buildSheetCopy('thisWasNotLoadedBefore', { name })}
        />
      )
    case 'unreadable':
      return (
        <NotFoundPanel
          tone={BAND_TONE[kind]}
          title={buildSheetCopy('couldNotShowThis', { name })}
          message={buildSheetCopy('thisSDataDoesntMatch', { name })}
          back={back}
        />
      )
  }
}
