/**
 * GameDowntime — the Downtime checklist on a Campaign's Party tab (play.md
 * §9): the crew's steps to tick, and what each Pilot has left, which their
 * player ticks on their own sheet. Only the Mediator starts and ends one; with
 * none running there is nothing here but their button, under the party.
 */

import { sheetPath } from 'game-domain/entityKinds'
import { pilotLabel } from 'game-domain/pilotLabel'
import { PILOT_STEPS, stepsLeft } from 'game-domain/rules/downtimeList'
import { Button, Ledger, SlabSection } from '../../components/index'
import { useConfirm } from '../../components/shared/useConfirm'
import { useServerAction } from '../../lib/connection/useServerAction'
import { playDowntimeCopy } from '../../messages/play-downtime'
import { useGameListing } from '../../replica/gameListing'
import { useSync } from '../../replica/syncContext'
import { useTableAct, useTableRead } from '../../replica/useTable'
import { DowntimeGuide, DowntimeSteps } from '../DowntimeSteps'
import { HUB_BODY } from './hubStyles.model'

const COLUMNS = [{ key: 'done', label: playDowntimeCopy('steps'), phone: true }] as const

export function GameDowntime({ gameId, mediator }: { gameId: string; mediator: boolean }) {
  const run = useTableRead('downtime.run', { gameId })
  const listing = useGameListing(gameId)
  const { canWrite } = useSync()
  const { confirm, dialog } = useConfirm()
  const end = useTableAct('downtime.end', gameId)
  if (!run || listing === undefined) return dialog
  const pilots = listing.pilots
    .filter(pilot => pilot.ownerId !== null)
    .map(pilot => {
      const id = pilot.appId ?? pilot._id
      return {
        id,
        name: pilotLabel(pilot.body as Record<string, unknown>),
        left: stepsLeft(run, id)
      }
    })
  return (
    <>
      <SlabSection
        as="h2"
        id="downtime-heading"
        title={playDowntimeCopy('downtime')}
        bodyStyle={HUB_BODY}
        {...(pilots.length === 0
          ? {}
          : {
              count: {
                label: playDowntimeCopy('pilotsDone'),
                value: pilots.filter(pilot => pilot.left.length === 0).length,
                max: pilots.length
              }
            })}
        actions={
          <>
            <DowntimeGuide />
            {mediator && (
              <Button
                variant="default"
                size="compact"
                disabled={!canWrite}
                onClick={() =>
                  confirm({
                    title: playDowntimeCopy('endTitle'),
                    body: [playDowntimeCopy('endBody')],
                    confirmLabel: playDowntimeCopy('end'),
                    pendingLabel: playDowntimeCopy('ending'),
                    tone: 'caution',
                    failure: playDowntimeCopy('couldNotEnd'),
                    onConfirm: async () => void (await end({}))
                  })
                }
              >
                {playDowntimeCopy('end')}
              </Button>
            )}
          </>
        }
      >
        <SlabSection
          as="h3"
          id="downtime-crew-heading"
          title={playDowntimeCopy('crew')}
          size="mini"
        >
          <DowntimeSteps gameId={gameId} pilotId={null} run={run} />
        </SlabSection>
        {pilots.length > 0 && (
          <Ledger
            open
            as="h3"
            title={playDowntimeCopy('pilots')}
            columns={COLUMNS}
            groups={[
              {
                key: 'pilots',
                rows: pilots.map(({ id, name, left }) => ({
                  id,
                  name,
                  href: sheetPath('pilot', id),
                  cells: [`${PILOT_STEPS.length - left.length}/${PILOT_STEPS.length}`],
                  under:
                    left.length === 0
                      ? undefined
                      : playDowntimeCopy('left', { steps: left.map(step => step.name).join(' · ') })
                }))
              }
            ]}
          />
        )}
      </SlabSection>
      {dialog}
    </>
  )
}

/** The Mediator's way to start one, while none runs. */
export function StartDowntime({ gameId }: { gameId: string }) {
  const run = useTableRead('downtime.run', { gameId })
  const { canWrite } = useSync()
  const start = useServerAction(useTableAct('downtime.start', gameId), {
    failure: playDowntimeCopy('couldNotStart'),
    toastId: 'downtime-start'
  })
  if (run !== null) return null
  return (
    <div>
      <Button
        variant="default"
        disabled={!canWrite || start.pending}
        onClick={() => void start.run({})}
      >
        {playDowntimeCopy('start')}
      </Button>
    </div>
  )
}
