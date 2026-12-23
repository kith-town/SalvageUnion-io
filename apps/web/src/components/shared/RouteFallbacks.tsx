/**
 * Router-level default fallbacks, and the panel the sheet surfaces show for a
 * record that is missing.
 *
 * Without them an unmatched URL hits TanStack's unstyled default and a slow
 * loader flashes a blank page.
 *
 * An unmatched URL is the site's own 404 (`NotFound`, as the static `/404`
 * draws it) with a way back to the Training Bay. `NotFoundPanel` is the missing
 * record's: `Sheet`'s missing-entity state and the sheet routes'
 * unknown-kind state compose it. Neither is the UI library's `RecoveryPanel`:
 * that panel carries `role="alert"` and centres its content, which is right for
 * a crash and wrong for a mistyped URL — announcing every 404 as an alert is an
 * accessibility regression, not a consolidation.
 */

import type { ComponentPropsWithoutRef, CSSProperties, ReactNode } from 'react'
import { space, themed } from '../../design/tokens'
import { PAGE_MEASURE } from '../../lib/pageMeasure'
import { sharedCopy } from '../../messages/components-shared'
import { PageShell } from '../app'
import { Text } from '../atoms/Text'
import type { ChapterTone } from '../index'
import { Button, ChapterBand, Pending } from '../index'
import { DidYouMeanIsland } from '../islands/DidYouMeanIsland'
import { SearchIsland } from '../islands/SearchIsland'
import { NotFound } from '../NotFound'
import { LoadingBand } from './LoadingBand'
import { loadingBandAt } from './loadingBand.model'

const SHELL = {
  alignItems: 'center',
  backgroundColor: themed.wkBg,
  display: 'flex',
  justifyContent: 'center',
  padding: space[24]
} satisfies CSSProperties

/** The wait under a loading page's band: on the page's own ground. */
const BAND_WAIT = { ...SHELL, backgroundColor: undefined } satisfies CSSProperties

/** What a dead end says, then its ways on: a column at the reading measure. */
const DEAD_END = {
  alignItems: 'flex-start',
  display: 'flex',
  flexDirection: 'column',
  gap: space[16],
  maxWidth: '65ch'
} satisfies CSSProperties

/** The 404's exit, at the head of its column (a flex column that would stretch it). */
const HANGAR_LINK = { alignSelf: 'flex-start' } satisfies CSSProperties

/** Full-viewport centering shell every standalone panel screen sits in. */
export function FullPageShell({ children, ...rest }: ComponentPropsWithoutRef<'main'>) {
  return (
    <main style={SHELL} {...rest}>
      {children}
    </main>
  )
}

type NotFoundPanelProps = {
  /** The area the missing thing belongs to: its band. Defaults to the Training Bay's. */
  tone?: ChapterTone
  /** The band's title, e.g. 'Page not found' / 'Pilot not found'. */
  title: string
  /** What is missing and why it might be. */
  message: ReactNode
  /** The exit path. Defaults to the Shelves, which are always somewhere to go. */
  back?: { href: string; label: string }
  /**
   * The one act that could open it (a sign-in, for a record kept on an
   * account), ahead of the exit. A record that is simply gone has none.
   */
  action?: ReactNode
}

/**
 * A dead end wears its area's chapter band, the plain fact its title, then one
 * line of body text, the act that could open it when there is one, and the way
 * back.
 */
export function NotFoundPanel({
  tone = 'build',
  title,
  message,
  back = { href: '/', label: sharedCopy('trainingBay') },
  action
}: NotFoundPanelProps) {
  return (
    <PageShell
      measure={PAGE_MEASURE}
      stack={false}
      band={
        <ChapterBand tone={tone} measure={PAGE_MEASURE}>
          {title}
        </ChapterBand>
      }
    >
      <div style={DEAD_END}>
        <Text variant="body">{message}</Text>
        {action}
        <Button href={back.href} back variant="ghost" size="compact">
          {back.label}
        </Button>
      </div>
    </PageShell>
  )
}

/**
 * Any unmatched URL (router defaultNotFoundComponent): the site's 404, its
 * search and "did you mean" rendered live, and the way back to the Training Bay.
 */
export function RouteNotFound() {
  return (
    <main>
      <NotFound
        search={<SearchIsland variant="hero" />}
        didYouMean={<DidYouMeanIsland />}
        back={
          <Button href="/" back variant="ghost" size="compact" style={HANGAR_LINK}>
            {sharedCopy('trainingBay')}
          </Button>
        }
      />
    </main>
  )
}

/**
 * A route's wait (chrome K6): `Pending`'s line, centred in the page shell.
 * The router's default pending component (no subject: "Loading the page…"),
 * and the app's wait on the reference data (`GameDataReady`) and on a Play
 * gate's session or Game. Where the address says what band the page wears, the
 * wait wears it (`loadingBandAt`), so the page's colour stands from the start.
 */
export function RoutePending({ label = sharedCopy('thePage') }: { label?: string }) {
  const band = loadingBandAt(window.location.pathname)
  if (band?.split) {
    // Its colour runs on down beside the page, as the page's own will (`SplitPage`).
    return (
      <main aria-busy="true" className="su-sheet-skeleton__split">
        <div className="su-sheet-skeleton__band">
          <LoadingBand {...band} />
        </div>
        <div className="su-page-gutters su-sheet-skeleton__halves">
          <div className="su-sheet-skeleton__side" />
          <div className="su-sheet-skeleton__body">
            <Pending label={label} />
          </div>
        </div>
      </main>
    )
  }
  if (band !== null) {
    return (
      <main aria-busy="true">
        <LoadingBand {...band} />
        <div style={BAND_WAIT}>
          <Pending label={label} />
        </div>
      </main>
    )
  }
  return (
    <FullPageShell aria-busy="true">
      <Pending label={label} />
    </FullPageShell>
  )
}
