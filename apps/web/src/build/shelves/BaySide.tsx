/**
 * The Training Bay's side half, the same on every tab and over them on a
 * phone: the pilot changed last, with their sheet, the ways to
 * make something new, and Backups.
 */

import { pilotLabel } from 'game-domain/pilotLabel'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { ReactNode } from 'react'
import { Button, InlineRef } from '../../components/index'
import { buildShelvesCopy } from '../../messages/build-shelves'

export function BaySide({
  pilot,
  game,
  newMech,
  canWrite,
  backups,
  status
}: {
  /** The pilot changed last; none with no pilots yet. */
  pilot: Pilot | undefined
  /** The Campaign they are in. */
  game: string | undefined
  newMech: ReactNode
  canWrite: boolean
  backups: ReactNode
  /** What the last import said. */
  status: string | null
}) {
  const name = pilot && pilotLabel(pilot)
  return (
    <div className="su-side-boxes">
      {pilot && name && (
        <section className="su-side-box" aria-label={buildShelvesCopy('pickUp')}>
          <p className="su-side-box__over">{buildShelvesCopy('pickUp')}</p>
          <p className="su-side-box__name">
            <InlineRef href={`/pilots/${pilot.id}`}>{name}</InlineRef>
          </p>
          {game && <p className="su-side-box__line">{game}</p>}
          <Button
            href={`/pilots/${pilot.id}`}
            variant="default"
            size="full"
            aria-label={buildShelvesCopy('sheetOf', { name })}
          >
            {buildShelvesCopy('sheet')}
          </Button>
        </section>
      )}
      {canWrite && (
        <section className="su-side-box" aria-labelledby="bay-make">
          <h2 id="bay-make" className="su-side-box__title">
            {buildShelvesCopy('makeSomethingNew')}
          </h2>
          <div className="su-side-box__acts">
            <Button href="/pilots/new" variant="default" size="full">
              {buildShelvesCopy('newPilot')}
            </Button>
            {newMech}
            <Button href="/crawlers/new" variant="default" size="full">
              {buildShelvesCopy('newCrawler')}
            </Button>
            <Button href="/starter" variant="default" size="full">
              {buildShelvesCopy('useTheStarterKit')}
            </Button>
          </div>
        </section>
      )}
      <div className="su-side-boxes__quiet">{backups}</div>
      <p role="status" aria-live="polite" className="su-shelves-band__status">
        {status}
      </p>
    </div>
  )
}
