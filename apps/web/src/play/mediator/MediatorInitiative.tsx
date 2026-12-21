/**
 * MediatorInitiative — Group Initiative on Mediate's table (r6 B4, Core Book
 * p.235–236): the round, the sides (the Pilots, then each opposition group),
 * whose side is to act, Next side and New round. New round asks who acts
 * first, and offers the Group Initiative Table (pinned in Rolls too), whose
 * roll answers it. Each seat and unit carries its Acted mark
 * (`PlayMediatorSeat`, `PlayNpcBox`); a pilot's fills when their turn ends.
 *
 * A tracker (`lib/rules/initiative.ts`): nothing is refused and no round
 * ends on its own, but a side all acted passes play on (r7 C3), said on the
 * tracker with its Undo; once everyone has acted, New round is the one
 * button. Give the turn still works within a side.
 */

import type { CSSProperties } from 'react'
import { SalvageUnionReference } from 'salvageunion-reference'
import {
  Button,
  CHAPTER_BAND_COLOR,
  Segmented,
  SegmentedOption,
  Stat,
  Toggle,
  tokens
} from '../../components/index'
import {
  firstSideOf,
  INITIATIVE_MODE,
  newRound,
  nextSide,
  roundDone,
  sideFor
} from '../../lib/rules/initiative'
import { mediatorCopy } from '../../messages/play-mediator'
import { PlayRollTable } from '../PlayRollTable'
import { recordPlayRoll } from '../playRolls.model'
import { INITIATIVE_TABLE } from '../tables.model'
import { fieldGroups } from './initiative.model'
import { NOTE, NOTE_MUTED } from './mediatorStyles.model'
import type { InitiativeTracker } from './useInitiative'
import { usePassingSides } from './useInitiative'
import type { PlayMediator } from './usePlayMediator'

const STACK = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[8]
} satisfies CSSProperties

const ROW = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[8]
} satisfies CSSProperties

export function MediatorInitiative({
  mediator,
  tracker
}: {
  mediator: PlayMediator
  tracker: InitiativeTracker
}) {
  const { initiative, set, lastStep } = tracker
  const live = mediator.canWrite
  const { sides } = tracker
  // A pilot's End my turn marks them Acted in the room; the side passes here (r7 C3).
  usePassingSides(mediator.gameId, tracker, live)
  if (initiative === null) {
    return live ? (
      <div style={ROW}>
        <Button size="compact" onClick={() => set(newRound(null))}>
          {mediatorCopy('startGroupInitiative')}
        </Button>
      </div>
    ) : null
  }

  const rounds = INITIATIVE_MODE === 'rounds'
  const groups = fieldGroups(mediator)
  const split = initiative.split ?? []
  const done = roundDone(initiative, sides)
  // What the app just did by itself, said once, with its Undo (r7 C3).
  const nameOf = (id: string) =>
    sides.flatMap(side => side.members).find(member => member.id === id)?.name ?? ''
  const stepWords =
    lastStep === null
      ? ''
      : [
          lastStep.acted === undefined
            ? ''
            : mediatorCopy('autoActed', { name: nameOf(lastStep.acted) }),
          lastStep.passedTo === undefined
            ? ''
            : mediatorCopy('autoPassed', {
                side: sides.find(side => side.id === lastStep.passedTo)?.name ?? ''
              })
        ]
          .filter(words => words !== '')
          .join(' ')
  const current = sides.find(side => side.id === initiative.side)
  const asking = rounds && initiative.side === undefined
  const table = asking ? SalvageUnionReference.RollTables.getByName(INITIATIVE_TABLE) : undefined
  const first = (answer: 'pilots' | 'opposition') =>
    set({ ...initiative, side: sideFor(answer, sides) })

  return (
    <section style={STACK} aria-label={mediatorCopy('groupInitiative')}>
      <div style={ROW}>
        {rounds && <Stat size="mini" label={mediatorCopy('round')} value={initiative.round} />}
        {current && <span style={NOTE}>{mediatorCopy('toAct', { side: current.name })}</span>}
      </div>
      {rounds && !asking && (
        <Segmented label={mediatorCopy('sides')} size="compact" wrap>
          {sides.map(side => (
            <SegmentedOption
              key={side.id}
              pressed={side.id === initiative.side}
              disabled={!live}
              onClick={() => set({ ...initiative, side: side.id })}
            >
              {side.name}
            </SegmentedOption>
          ))}
        </Segmented>
      )}
      {/* One Opposition, however prep added them; a group can be split off (r7 C4, p.236). */}
      {live && groups.length > 0 && (
        <div style={ROW}>
          {groups.map(group => {
            const isSplit = split.includes(group.id)
            return (
              <Toggle
                key={group.id}
                size="mini"
                pressed={isSplit}
                glyph={isSplit ? '✓' : undefined}
                onClick={() => {
                  const next = isSplit ? split.filter(id => id !== group.id) : [...split, group.id]
                  const { split: _was, ...rest } = initiative
                  set(next.length === 0 ? rest : { ...rest, split: next })
                }}
              >
                {mediatorCopy('splitOff', { name: group.name })}
              </Toggle>
            )
          })}
        </div>
      )}
      {asking && live && (
        <>
          <p style={NOTE_MUTED}>{mediatorCopy('whoActsFirst')}</p>
          <div style={ROW}>
            <Button size="compact" onClick={() => first('pilots')}>
              {mediatorCopy('pilotsFirst')}
            </Button>
            <Button size="compact" onClick={() => first('opposition')}>
              {mediatorCopy('oppositionFirst')}
            </Button>
          </div>
          {table && (
            <PlayRollTable
              table={table.table}
              name={table.name}
              size="mini"
              tone={CHAPTER_BAND_COLOR.rules}
              onRollResult={(text, _key, dice) => {
                recordPlayRoll({
                  tableName: table.name,
                  rolls: dice,
                  label: table.name,
                  outcome: text
                })
                const [total] = dice
                if (total !== undefined) first(firstSideOf(total))
              }}
            />
          )}
        </>
      )}
      {done && <p style={NOTE}>{mediatorCopy('everyoneHasActed')}</p>}
      {stepWords !== '' && (
        <div style={ROW} role="status">
          <span style={NOTE_MUTED}>{stepWords}</span>
          {live && (
            <Button
              variant="ghost"
              size="mini"
              aria-label={mediatorCopy('undoStepLabel', { what: stepWords })}
              onClick={tracker.undoStep}
            >
              {mediatorCopy('undoStep')}
            </Button>
          )}
        </div>
      )}
      {live && (
        <div style={ROW}>
          {/* Everyone has acted: New round is the one way on (r7 C3). */}
          {rounds && !asking && !done && (
            <Button
              size="compact"
              // N presses it (r8 B10, `useMediatorKeys`).
              data-initiative-next=""
              onClick={() => set({ ...initiative, side: nextSide(sides, initiative.side) })}
            >
              {mediatorCopy('nextSide')}
            </Button>
          )}
          <Button
            size="compact"
            variant={done ? 'primary' : 'default'}
            onClick={() => set(newRound(initiative))}
          >
            {mediatorCopy('newRound')}
          </Button>
          {/* Says what it ends, as the encounter's and the session's do (r8 B10). */}
          <Button variant="ghost" size="compact" onClick={() => set(null)}>
            {mediatorCopy('endInitiative')}
          </Button>
        </div>
      )}
      <p style={NOTE_MUTED}>{mediatorCopy('initiativeNote')}</p>
    </section>
  )
}

/**
 * A seat's or a unit's Acted mark while the tracker is kept: the Mediator's
 * to fill or clear; read-only, the word alone. Its name starts with the word
 * it shows, To act or Acted (r8 B5, MD8-26).
 */
export function ActedMark({
  name,
  acted,
  onToggle
}: {
  name: string
  acted: boolean
  onToggle?: (() => void) | undefined
}) {
  if (!onToggle) return acted ? <Stat size="mini" label={mediatorCopy('acted')} /> : null
  return (
    <Toggle
      size="mini"
      pressed={acted}
      glyph={acted ? '✓' : undefined}
      aria-label={mediatorCopy(acted ? 'actedFor' : 'notActedFor', { name })}
      onClick={onToggle}
    >
      {acted ? mediatorCopy('acted') : mediatorCopy('notActed')}
    </Toggle>
  )
}
