import type { Fact } from 'salvageunion-reference'
import { budgetFacts, naturalContext } from 'salvageunion-reference'
import { factCopy } from '../../../messages/components-entity'
import type { EntityFormModel } from '../types'
import type { FactPart } from './factParts'
import { factParts } from './factParts'

/** A measure whose short label is its unit, said after its number: "46 SP". */
const UNITS: ReadonlySet<string> = new Set(['HP', 'SP', 'EP', 'SV'])

/** A fact in words: "Tech 2", "3 slots", "46 SP", "Upkeep 5". */
function factText({ key, label, short, value }: Fact): string {
  if (key === 'tech-level') return factCopy('tech', { level: value })
  if (key === 'ref-stat-slotsRequired') {
    return Number(value) === 1 ? factCopy('slot') : factCopy('slots', { count: value })
  }
  return UNITS.has(short) ? `${value} ${short}` : `${label} ${value}`
}

/** The facts an action's own line words (`factParts`): its damage, then its range. */
const IN_ACTION = new Set(['range', 'damage'])

/**
 * What an entity is, as the one quiet line under its name in a list (a Catalog
 * tile, a 404's guess): its Tech Level, the measure its kind is known by, how
 * hard and how far, then its cost. With `every`, all its measures.
 */
export function tileFacts(
  model: EntityFormModel,
  { omit = [], every = false }: { omit?: readonly string[]; every?: boolean } = {}
): FactPart[] {
  const budget = budgetFacts(model.facts, naturalContext(model.kind))
  // Of its measures its kind's one; its other facts (a hybrid's requirement) all stay.
  const facts = model.facts.filter(
    fact =>
      !omit.includes(fact.key) &&
      (every || budget.includes(fact) || !fact.key.startsWith('ref-stat-'))
  )
  const reach = factParts({
    facts: facts.filter(fact => IN_ACTION.has(fact.key)),
    traits: [],
    actionType: undefined,
    mechActionType: undefined
  })
  return [
    ...facts
      .filter(fact => !IN_ACTION.has(fact.key))
      .map(fact => ({ key: fact.key, text: factText(fact) })),
    ...reach,
    ...(model.cost ? [{ key: 'cost', text: model.cost }] : [])
  ]
}
