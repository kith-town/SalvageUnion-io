/**
 * PlayGameStateSwitch — the Mediator's game state in the Play bar (play.md
 * §10): one Compact `Segmented` control, Scene | Begin
 * Downtime, in the Situation switch's place.
 *
 *  - **Begin Downtime** starts it at the first step, which moves every
 *    player's screen into Downtime (their Situation follows the Game's row),
 *    so it asks once first, as ending does (r2 E2); the room tells the table.
 *    Running, the option reads "Downtime · Step 3".
 *  - **Scene** ends it. At the last step it simply ends; before it, it asks
 *    first, since a new Downtime starts from the first step and its upkeep is
 *    due again (ADR-007); so does a Bay the Deterioration roll left to pick.
 *
 * Every option is off while writes cannot go.
 */

import { downtimeStepCount, UPKEEP_STEP_NAME } from 'game-domain/rules/downtime'
import type { CSSProperties } from 'react'
import { useState } from 'react'
import { ConfirmDialog } from '../../components/app'
import { Segmented, SegmentedOption, tokens } from '../../components/index'
import { playDowntimeCopy } from '../../messages/play-downtime'
import { mediatorCopy } from '../../messages/play-mediator'
import type { PlayDowntime } from '../situation.model'
import { useTidyUp } from '../useTidyUp'
import { downtimeOptionLabel } from './mediatorTable.model'

const ROW = { alignItems: 'center', display: 'flex', gap: tokens.space[8] } satisfies CSSProperties

const GROW = { flex: '1 1 0%' } satisfies CSSProperties

/** The leading label sits on the Play bar's band: its foreground (`PlayBar`). */
const LABEL = {
  color: 'inherit',
  fontFamily: tokens.font.cond,
  fontSize: tokens.fontSize.caption,
  letterSpacing: tokens.tracking.capsTight
} satisfies CSSProperties

/** Below `lg`, pinned: the options share the screen's width (`fill`). */
const FILL_ROW = { ...ROW, width: '100%' } satisfies CSSProperties

export function PlayGameStateSwitch({
  downtime,
  canWrite,
  fill = false,
  gameId = null
}: {
  downtime: PlayDowntime
  canWrite: boolean
  /** The Game: Begin Downtime tidies what its encounter left, in the same press (r6 C2). */
  gameId?: string | null
  /** Pinned below `lg`: no leading label, the options share the row (play.md §11). */
  fill?: boolean
}) {
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [confirmBegin, setConfirmBegin] = useState(false)
  const tidy = useTidyUp(gameId)
  const { running, stepIndex, bayOwed = false } = downtime.downtime
  const count = downtimeStepCount()
  const last = (stepIndex ?? 0) >= count - 1

  return (
    <div style={fill ? FILL_ROW : ROW}>
      {!fill && (
        <span className="su-play-bar__state-word" style={LABEL} aria-hidden="true">
          {mediatorCopy('gameState')}
        </span>
      )}
      <Segmented
        label={mediatorCopy('gameState')}
        size="compact"
        fill={fill}
        style={fill ? GROW : undefined}
      >
        <SegmentedOption
          pressed={!running}
          disabled={!canWrite}
          onClick={() => {
            if (!running) return
            if (last && !bayOwed) downtime.end()
            else setConfirmEnd(true)
          }}
        >
          {mediatorCopy('scene')}
        </SegmentedOption>
        <SegmentedOption
          pressed={running}
          disabled={!canWrite}
          onClick={() => {
            if (running) return
            tidy.reset()
            setConfirmBegin(true)
          }}
        >
          {downtimeOptionLabel(running, stepIndex)}
        </SegmentedOption>
      </Segmented>
      <ConfirmDialog
        open={confirmBegin}
        onOpenChange={setConfirmBegin}
        title={mediatorCopy('beginDowntimeAsk')}
        body={
          tidy.boxes === null ? (
            mediatorCopy('beginDowntimeBody', { count })
          ) : (
            <>
              {mediatorCopy('beginDowntimeBody', { count })}
              {tidy.boxes}
            </>
          )
        }
        confirmLabel={mediatorCopy('beginDowntime')}
        onConfirm={async () => {
          await tidy.run()
          downtime.begin()
        }}
      />
      <ConfirmDialog
        open={confirmEnd}
        onOpenChange={setConfirmEnd}
        tone="danger"
        title={mediatorCopy('endDowntimeEarly')}
        body={
          <>
            <span>
              {mediatorCopy('theTableIsOnStep', {
                value: (stepIndex ?? 0) + 1,
                count,
                upkeepStepName: UPKEEP_STEP_NAME
              })}
            </span>
            {bayOwed && (
              <span>{playDowntimeCopy('bayStillOwed', { upkeepStepName: UPKEEP_STEP_NAME })}</span>
            )}
          </>
        }
        confirmLabel={mediatorCopy('endDowntime')}
        onConfirm={() => {
          downtime.end()
        }}
      />
    </div>
  )
}
