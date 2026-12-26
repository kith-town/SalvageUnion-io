import { damageLed, rangeWords } from '../../../lib/factWords'
import type { EntityFormModel } from '../types'
import { actionTypeStamps } from './actionStamps'
import type { TagItem } from './tagItems'
import { traitTags } from './tagItems'

/** One fact of the line; a trait keeps its entry. */
export type FactPart = {
  key: string
  text: string
  tag?: TagItem | undefined
  /** What the fact means, over it on hover and focus. */
  hint?: string | undefined
  /** A choice or the Tech Level changed it from the printed one. */
  changed?: boolean | undefined
}

type Facts = Pick<EntityFormModel, 'actionType' | 'mechActionType' | 'facts' | 'traits'>

/** "Turn Action (Mech)" as running text: "Turn action (Mech)". */
const inSentence = (stamp: string): string => stamp.replace(/ Action\b/, ' action')

/** A measured fact in words; a keyword value ("Range | Close") is worded as an action's own. */
const measured = (name: string, value: string): string => {
  const key = name.toLowerCase()
  if (key === 'range') return rangeWords(value)
  if (key === 'damage') return damageLed(value)
  return `${name} ${value}`
}

/** Where a fact stands in the line: damage, range, what it takes, its traits. */
const RANK: Readonly<Record<string, number>> = { damage: 0, range: 1 }
const rankOf = (part: FactPart): number => (part.tag ? 3 : (RANK[part.key] ?? 2))

/**
 * What an entity's action does, in words and in THE order (E17): its damage,
 * its range, how long it takes, then its traits. Every quiet line of facts is
 * made here, so the Reference, a sheet and a printed page say one line.
 */
export function factParts(model: Facts): FactPart[] {
  const parts: FactPart[] = [
    ...actionTypeStamps(model.actionType, model.mechActionType).map(stamp => ({
      key: stamp,
      text: inSentence(stamp)
    })),
    ...model.facts
      .filter(fact => fact.group === 'action' || fact.key === 'range' || fact.key === 'damage')
      .map(fact => ({ key: fact.key, text: measured(fact.label, String(fact.value)) })),
    ...model.traits.map((trait, index) => {
      const param = trait.param?.trim()
      return {
        key: `${trait.name}-${index}`,
        // Its own name, not its chip's short one ("RNG").
        text: param ? measured(trait.name, param) : trait.name,
        tag: traitTags([trait])[0]
      }
    })
  ]
  return parts.sort((a, b) => rankOf(a) - rankOf(b))
}
