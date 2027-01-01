/**
 * PilotDowntime — a Pilot's own steps of the Downtime their Campaign is in
 * (play.md §9), over the first page of their sheet: for their player, who
 * ticks them whenever they like, and the Mediator. Nothing while none runs, to
 * the rest of the crew, or on paper.
 */

import { PILOT_STEPS, stepsLeft } from 'game-domain/rules/downtimeList'
import type { Pilot } from 'game-domain/schemas/pilot'
import { SlabSection } from '../../components/index'
import { useMyPerson } from '../../lib/auth/session'
import { playDowntimeCopy } from '../../messages/play-downtime'
import { DowntimeGuide, DowntimeSteps } from '../../play/DowntimeSteps'
import { useGameListing } from '../../replica/gameListing'
import { useTableRead } from '../../replica/useTable'
import { useSheetInset } from './sheetInset.model'
import { useSheetTab } from './sheetTab.model'

/** A section's gap over the page's first. */
const ABOVE_THE_PAGE = { marginBottom: 'var(--space-24)' } as const

export function PilotDowntime({ pilot, gameId }: { pilot: Pick<Pilot, 'id'>; gameId: string }) {
  const tab = useSheetTab()
  const inset = useSheetInset() !== null
  const run = useTableRead('downtime.run', { gameId })
  const members = useTableRead('games.members', { gameId })
  const listing = useGameListing(gameId)
  const viewerId = useMyPerson()
  const owner = listing?.pilots.find(each => each.appId === pilot.id)?.ownerId ?? null
  const mediates = members?.find(each => each.userId === viewerId)?.mediator === true
  if (!run || owner === null || inset || tab !== 'sheet') return null
  if (owner !== viewerId && !mediates) return null
  const left = stepsLeft(run, pilot.id).length
  return (
    <div data-print="hide" style={ABOVE_THE_PAGE}>
      <SlabSection
        as="h2"
        id="pilot-downtime-heading"
        title={playDowntimeCopy('downtime')}
        fold={left === 0 ? 'closed' : 'open'}
        count={{
          label: playDowntimeCopy('steps'),
          value: PILOT_STEPS.length - left,
          max: PILOT_STEPS.length
        }}
        actions={<DowntimeGuide />}
      >
        <DowntimeSteps gameId={gameId} pilotId={pilot.id} run={run} />
      </SlabSection>
    </div>
  )
}
