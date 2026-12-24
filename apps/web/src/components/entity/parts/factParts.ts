import { damageLed, damageWords, rangeWords } from '../../../lib/factWords'
import type { EntityFormModel } from '../types'
import { actionTypeStamps } from './actionStamps'
import type { TagItem } from './tagItems'
import { traitTags } from './tagItems'

/** One fact of the line; a trait keeps its entry. */
export type FactPart = { key: string; text: string; tag?: TagItem | undefined }

/** The facts of an action's own card, in the order a table asks for them (`actionFacts`). */
export type ActionFacts = { damage: string | undefined; facts: FactPart[]; traits: FactPart[] }

type Facts = Pick<EntityFormModel, 'actionType' | 'mechActionType' | 'facts' | 'traits'>

/** "Turn Action (Mech)" as running text: "Turn action (Mech)". */
const inSentence = (stamp: string): string => stamp.replace(/ Action\b/, ' action')

/** A measured fact in words; a keyword value ("Range | Close") is worded as an action's own. */
const measured = (name: string, value: string): string => {
  const key = name.toLowerCase()
  if (key === 'range') return rangeWords(value)
  if (key === 'damage') return damageWords(value)
  return `${name} ${value}`
}

/**
 * What an entity's action does, in words: how long it takes, its range, its
 * damage and its traits. Every quiet line of facts is made here, so a sheet,
 * a class page and a pilot's tree word one alike.
 */
export function factParts(model: Facts): FactPart[] {
  return [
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
}

/**
 * An action's facts on its own card at reading size: its damage first, then
 * its range, how long it takes, and its traits as one list ("Damage 3 HP ·
 * Close Range · Turn action · Ballistic, Unwieldy").
 */
export function actionFacts(model: Facts): ActionFacts {
  const damage = model.facts.find(fact => fact.key === 'damage')
  const parts = factParts(model).filter(part => part.key !== 'damage')
  const rank = (part: FactPart) => (part.key === 'range' ? 0 : 1)
  return {
    damage: damage && damageLed(String(damage.value)),
    facts: parts.filter(part => !part.tag).sort((a, b) => rank(a) - rank(b)),
    traits: parts.filter(part => part.tag)
  }
}
