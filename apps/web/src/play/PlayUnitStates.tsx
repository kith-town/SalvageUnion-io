/**
 * What a unit's box says of its state besides its vitals (play.md §4): a
 * mech's Shut down and Vulnerable (r7 B2), and a pilot's Critical Injury
 * offered to the sheet (r7 B6). Plain level-2 content: chips and a button.
 */

import { pilotLabel } from 'game-domain/pilotLabel'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { CSSProperties } from 'react'
import { useState } from 'react'
import { Button, Stat, Text, tokens } from '../components/index'
import { changesUndoToast } from '../lib/changeUndoToast'
import type { Injury } from '../lib/rules/injuries'
import { countInjury, injuryName, withoutInjury } from '../lib/rules/injuries'
import { runWrite } from '../lib/runWrite'
import { pilotTurn, writeInTurn } from '../lib/writeInTurn'
import { playCopy } from '../messages/play'
import { PLAY_TXN } from '../replica/provenance'
import type { UnitsStore } from '../replica/units'
import { rolledInjury } from './criticalInjury.model'
import { usePlayRollLog } from './playRolls.model'
import { powerBackOn, REACTOR_STATE_TEXT, reactorStates } from './reactorWrites.model'

type UnitStore = UnitsStore

/** A row of level-2 chips, wrapping as a whole, as the box's others are. */
const CHIPS = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[6],
  minWidth: 0
} satisfies CSSProperties

/**
 * Shut down and Vulnerable, as chips under the vitals (r7 B2), never only the
 * Reactor row's toggle: a live mech's Shut down offers Power back on, as the
 * result's own duration says (Core Book p.235). Nothing shows while it runs.
 */
export function ReactorStates({
  mech,
  live,
  store
}: {
  mech: Mech
  live: boolean
  store: UnitStore
}) {
  const states = reactorStates(mech.conditions)
  if (states.length === 0) return null
  const shut = states.includes('shutdown')
  return (
    <div style={CHIPS}>
      {states.map(state => (
        <Stat
          key={state}
          size="mini"
          state="critical"
          label={REACTOR_STATE_TEXT[state]}
          {...(state === 'shutdown' ? { hoverText: playCopy('shutDownReactivates') } : {})}
        />
      ))}
      {shut && live ? (
        <Button
          size="mini"
          aria-label={playCopy('powerBackOnOf', { name: mech.name })}
          onClick={() => powerBackOn(store.getState(), mech)}
        >
          {playCopy('powerBackOn')}
        </Button>
      ) : null}
    </div>
  )
}

/** The Critical Injury rolls already applied in this tab, by roll id. */
const appliedInjuries = new Set<string>()

/**
 * The last roll's Critical Injury, offered to the pilot's sheet (r7 B6): one
 * press writes the injury, and with it the Max HP it costs, as an injury on
 * the sheet does, with Undo. Offered only while that roll is the newest.
 */
export function ApplyInjury({
  pilot,
  maxHp,
  store
}: {
  pilot: Pilot
  maxHp: number
  store: UnitStore
}) {
  const last = usePlayRollLog().at(-1)
  const [, applied] = useState(0)
  const injury = last === undefined ? null : rolledInjury(last)
  if (last === undefined || injury === null || appliedInjuries.has(last.id)) return null
  const name = injuryName(injury)
  const apply = () => {
    const taken: Injury = { severity: injury, note: '' }
    // The list as it stands when each write's turn comes: the sheet edits it too.
    const write = (next: (from: Injury[]) => Injury[]) =>
      writeInTurn(pilotTurn(pilot.id), () => {
        const now = (store.getState().get('pilot', pilot.id) ?? pilot).injuries ?? []
        return store.getState().update('pilot', pilot.id, { injuries: next(now) }, PLAY_TXN)
      })
    // How many like it were there before: once healed on the sheet, Undo has
    // nothing left to take back, and never heals an older one.
    let older = 0
    appliedInjuries.add(last.id)
    applied(n => n + 1)
    runWrite(
      () =>
        write(from => {
          older = countInjury(from, taken)
          return [...from, taken]
        }),
      () =>
        changesUndoToast({
          id: `pilot:${pilot.id}:injuries`,
          did: playCopy('injuryApplied', { injury: name }),
          changes: [
            {
              key: 'maxHp',
              label: playCopy('maxHp'),
              from: maxHp,
              to: maxHp - (injury === 'major' ? 2 : 1)
            }
          ],
          undo: () =>
            runWrite(() =>
              write(from => (countInjury(from, taken) > older ? withoutInjury(from, taken) : from))
            )
        })
    )
  }
  return (
    <Text variant="note">
      <Button
        size="compact"
        aria-label={playCopy('applyInjuryTo', { injury: name, name: pilotLabel(pilot) })}
        onClick={apply}
      >
        {playCopy('applyInjury', { injury: name })}
      </Button>
    </Text>
  )
}
