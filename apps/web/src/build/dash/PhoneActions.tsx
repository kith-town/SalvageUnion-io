/**
 * PhoneActions — what a unit can do now, one line each at the top of its sheet in
 * one column (`Strip`'s `actions`): its name, a quiet line of what it is, and one
 * button that says what it costs. The button opens the sheet's Roll on it; the
 * name opens its rules in place.
 */

import { useContext, useId } from 'react'
import type { RefMetaEntity } from 'salvageunion-reference'
import { ActLine } from '../../components/app'
import { capsLabel, cn } from '../../components/index'
import { rangeWords } from '../../lib/factWords'
import type { PlayAction } from '../../lib/rules/actionList'
import { actionRow } from '../../lib/rules/actionRow'
import { buildDashCopy } from '../../messages/build-dash'
import { buildRollCopy } from '../../messages/build-roll'
import { SheetRollContext } from '../roll/rollContext.model'
import { asks, attacks } from '../roll/sheetRoll.model'
import { stated } from './itemFact.model'
import { RowRules } from './RowRules'

const CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

/** A thing the unit does that no roll is made for: a crawler's upkeep. */
export type PhoneAct = {
  key: string
  name: string
  note: string
  /** What the button says ("Pay"); its name leads with it. */
  act: string
  onPress: () => void
}

/** Its name, less the item it is listed under: "Patch (Handheld Riveting Gun)" is Patch. */
const nameOf = ({ name, ownerName }: PlayAction): string => name.replace(` (${ownerName})`, '')

const sentence = (parts: readonly string[]): string => {
  const line = parts.filter(Boolean).join(', ')
  return line.charAt(0).toUpperCase() + line.slice(1)
}

/** What it is, whose, how long it takes, how far it reaches and how many are left. */
function noteOf(action: PlayAction, left: number | null, techLevel: number | undefined): string {
  const { model } = actionRow(action, { techLevel })
  const { actionType } = action.action
  const range = model.facts.find(fact => fact.key === 'range')?.value ?? stated(model, 'range')
  const whose = action.companion?.name ?? action.ownerName
  return sentence([
    whose !== action.name
      ? whose
      : action.kind === 'ability'
        ? buildDashCopy('ability')
        : action.kind === 'chassis'
          ? buildDashCopy('chassisAbility')
          : '',
    actionType === undefined
      ? ''
      : actionType === 'Reaction'
        ? buildDashCopy('reaction')
        : actionType === 'Passive'
          ? buildDashCopy('passive')
          : buildDashCopy('actionOf', {
              type: actionType === 'DownTime' ? 'Downtime' : actionType.toLowerCase()
            }),
    range === '' ? '' : rangeWords(range),
    left === null ? '' : buildDashCopy('usesOf', { left, max: action.economy.maxUses })
  ])
}

/** Its price in AP or EP, where it has one. */
function priceOf(action: PlayAction): string | undefined {
  if (asks(action).cost)
    return buildRollCopy(action.currency === 'AP' ? 'ap' : 'ep', { count: 'X' })
  const { epCost } = action.economy
  return epCost > 0
    ? buildRollCopy(action.currency === 'AP' ? 'ap' : 'ep', { count: epCost })
    : undefined
}

export function PhoneActions({
  lead = [],
  techLevel
}: {
  /** First in the list. */
  lead?: readonly PhoneAct[]
  /** The Tech Level its items read. */
  techLevel?: number | undefined
}) {
  const host = useContext(SheetRollContext)
  const titleId = useId()
  // What every pilot can do is in the Roll's own list, not here.
  const actions = (host?.actions ?? []).filter(action => !action.everyday)
  if (!host || lead.length + actions.length === 0) return null
  return (
    <section aria-labelledby={titleId} className="su-acts" data-print="hide">
      <h2 id={titleId} className={cn('su-acts__title', CAPS)}>
        {buildDashCopy('actions')}
      </h2>
      <ul className="su-acts__list">
        {lead.map(({ key, name, note, act, onPress }) => (
          <ActLine
            key={key}
            name={name}
            note={note}
            act={act}
            actLabel={act === name ? name : `${act}: ${name}`}
            opensDialog
            onPress={onPress}
          />
        ))}
        {actions.map(action => {
          const attack = attacks(action)
          const price = priceOf(action)
          const use = buildRollCopy(attack ? 'attackWith' : 'useNamed', { name: action.name })
          return (
            <ActLine
              key={action.key}
              name={nameOf(action)}
              note={noteOf(action, host.usesLeft(action), techLevel)}
              act={price ?? buildRollCopy(attack ? 'attack' : 'use')}
              actLabel={price ? `${use}, ${price}` : use}
              opensDialog
              onPress={() => host.start([action])}
              rules={() => (
                <RowRules
                  entity={action.action as RefMetaEntity}
                  {...(action.kind === 'chassis' ? { chassisName: action.ownerName } : {})}
                />
              )}
            />
          )
        })}
      </ul>
    </section>
  )
}
