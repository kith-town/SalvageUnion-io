/**
 * PhoneActions — what a unit can do now, one line each at the top of its sheet in
 * one column (`Strip`'s `actions`): its name, a quiet line of what it is with its
 * Damage first, what it costs, and one button. The button opens the sheet's Roll on it; the
 * name opens its rules in place.
 */

import type { ReactNode } from 'react'
import { useContext, useId } from 'react'
import type { RefMetaEntity } from 'salvageunion-reference'
import { ActLine } from '../../components/app'
import { capsLabel, cn } from '../../components/index'
import { damageLed, FACT_DOT, rangeWords } from '../../lib/factWords'
import type { PlayAction } from '../../lib/rules/actionList'
import { actionRow } from '../../lib/rules/actionRow'
import { stripHostParenthetical } from '../../lib/stripHostParenthetical'
import { buildDashCopy } from '../../messages/build-dash'
import { buildRollCopy } from '../../messages/build-roll'
import { SheetRollContext } from '../roll/rollContext.model'
import { asks, attacks } from '../roll/sheetRoll.model'
import { Cost } from './Cost'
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

const sentence = (parts: readonly string[]): string => {
  const line = parts.filter(Boolean).join(FACT_DOT)
  return line.charAt(0).toUpperCase() + line.slice(1)
}

/** What it does to its target, first; what it is, whose, how far it reaches, how long it takes and how many are left. */
function noteOf(action: PlayAction, left: number | null, techLevel: number | undefined): ReactNode {
  const { model } = actionRow(action, { techLevel })
  const { actionType } = action.action
  const range = model.facts.find(fact => fact.key === 'range')?.value ?? stated(model, 'range')
  const damage = model.facts.find(fact => fact.key === 'damage')?.value ?? stated(model, 'damage')
  const whose = action.companion?.name ?? action.ownerName
  const rest = sentence([
    whose !== action.name
      ? whose
      : action.kind === 'ability'
        ? buildDashCopy('ability')
        : action.kind === 'chassis'
          ? buildDashCopy('chassisAbility')
          : '',
    range === '' ? '' : rangeWords(range),
    actionType === undefined
      ? ''
      : actionType === 'Reaction'
        ? buildDashCopy('reaction')
        : actionType === 'Passive'
          ? buildDashCopy('passive')
          : buildDashCopy('actionOf', {
              type: actionType === 'DownTime' ? 'Downtime' : actionType.toLowerCase()
            }),
    left === null ? '' : buildDashCopy('usesOf', { left, max: action.economy.maxUses })
  ])
  if (damage === '') return rest
  return (
    <>
      <b>{damageLed(String(damage))}</b>
      {rest && FACT_DOT}
      {rest}
    </>
  )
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
              name={stripHostParenthetical(action.name, action.ownerName)}
              note={noteOf(action, host.usesLeft(action), techLevel)}
              cost={price && <Cost cost={price} />}
              act={buildRollCopy(attack ? 'attack' : 'use')}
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
