/**
 * StarterSetRoster — Leyline Press's pre-generated crew on its own page: the
 * one Ledger every surface lists it with (`StarterCrewLedger`).
 *
 * It is a pseudo-Game rather than a Game. Nobody is a member, nothing in it can
 * change, and it is the same for everyone — signed out included, because
 * reading it needs no account. Each line opens the build's read-only sheet
 * (`/starter/:kind/:id`), and, signed in, offers "Make a copy" into Shelves or one of
 * the player's Games. The copy is theirs; the template is untouched
 * (`lib/starterSet/copyStarter.ts`).
 *
 * The band's control copies the whole crew at once (`CopyCrew`), and
 * `?copy=crew` offers that copy on arrival: the SRD's Starter Set landing
 * links here with it.
 *
 * On its own page the Quickstart's crew follows, laid out the same way under
 * its own Slab, whose control copies that crew (`?copy=quickstart`).
 *
 * Rendered on its own page (`/starter`) and under the sign-in panel on a
 * signed-out Roster.
 */

import type { CSSProperties } from 'react'
import { PageShell } from '../../components/app'
import { ChapterBand, Slab, Text, tokens } from '../../components/index'
import { useConfirm } from '../../components/shared/useConfirm'
import { PAGE_MEASURE } from '../../lib/pageMeasure'
import {
  QUICKSTART_BOOK,
  STARTER_SET_ADVENTURE,
  STARTER_SET_PUBLISHER
} from '../../lib/starterSet/starterTemplates'
import { buildStarterSetCopy } from '../../messages/build-starter-set'
import { useSync } from '../../replica/syncContext'
import { showsSignedOutView } from '../account/signedOutView.model'
import { RailActs } from '../sheet/RailActs'
import { CopyCrew } from './CopyCrew'
import { StarterAside } from './StarterAside'
import { StarterCrewLedger } from './StarterCrewLedger'
import { useCopyCrewOnArrival } from './useCopyCrewOnArrival'

const HEADER = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[8],
  marginBottom: tokens.space[12]
} satisfies CSSProperties

// Under the signed-out Roster's sign-in panel the h2 keeps its distance. On its
// own page the band is the page shell's first child, so it bleeds to the
// masthead.
const SUB_HEADER = { ...HEADER, marginTop: tokens.space[32] } satisfies CSSProperties

type StarterSetRosterProps = {
  /** `h1` on its own page; `h2` under the signed-out Roster's sign-in panel. */
  headingLevel?: 'h1' | 'h2'
  /** The page's `?copy=`: `crew` offers the whole crew's copy on arrival. */
  copy?: string
}

export function StarterSetRoster({ headingLevel = 'h2', copy }: StarterSetRosterProps) {
  const { status } = useSync()
  // While the session settles, the words the reader this browser remembers will get.
  const mine = status === 'live' || (status === 'syncing' && !showsSignedOutView(status))
  const { confirm, dialog } = useConfirm()
  useCopyCrewOnArrival(copy, confirm)

  const body = (
    // The crew as a paired manifest.
    <>
      <section aria-label={buildStarterSetCopy('starterSet2')}>
        <div style={headingLevel === 'h1' ? HEADER : SUB_HEADER}>
          {headingLevel === 'h2' && (
            <Slab as="h2" label={buildStarterSetCopy('starterSet2')} flush />
          )}
          <Text variant="body">
            {buildStarterSetCopy('thePreGeneratedCrewOwnedBy', {
              adventure: STARTER_SET_ADVENTURE,
              publisher: STARTER_SET_PUBLISHER
            })}{' '}
            {mine
              ? buildStarterSetCopy('copyOneIntoYourTraining')
              : buildStarterSetCopy('signInToCopyOne')}
          </Text>
        </div>
        {/* On its own page the band's h1 stands over the ledgers: they are h2. */}
        <StarterCrewLedger confirm={confirm} as={headingLevel === 'h1' ? 'h2' : 'h3'} />
      </section>
      {headingLevel === 'h1' && (
        <section aria-label={buildStarterSetCopy('quickstartCrew')}>
          <div style={SUB_HEADER}>
            <Slab
              as="h2"
              label={buildStarterSetCopy('quickstartCrew')}
              actions={<CopyCrew confirm={confirm} roster="quickstart" />}
              flush
            />
            <Text variant="body">
              {buildStarterSetCopy('quickstartCrewIntro', { book: QUICKSTART_BOOK })}{' '}
              {mine
                ? buildStarterSetCopy('copyOneIntoYourTraining')
                : buildStarterSetCopy('signInToCopyOne')}
            </Text>
          </div>
          <StarterCrewLedger roster="quickstart" confirm={confirm} />
        </section>
      )}
      {dialog}
    </>
  )
  if (headingLevel === 'h2') return body
  // Its own page sits on the page measure (ruleset §1.10), band and body alike.
  return (
    <PageShell
      measure={PAGE_MEASURE}
      band={
        <ChapterBand
          tone="build"
          measure={PAGE_MEASURE}
          // The page's act rides the area rail.
          corner={
            <RailActs>
              <CopyCrew confirm={confirm} />
            </RailActs>
          }
        >
          {buildStarterSetCopy('starterSet2')}
        </ChapterBand>
      }
    >
      {/* The crews stand in the page's main track, as a Reference Page's do,
          the way to the table and the book in the side track beside them. */}
      <div className="su-starter-tracks">
        <div className="su-main-track">{body}</div>
        <StarterAside signedIn={status === 'live'} />
      </div>
    </PageShell>
  )
}
