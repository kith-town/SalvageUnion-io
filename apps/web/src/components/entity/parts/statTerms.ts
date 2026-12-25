import { bookQuote } from 'salvageunion-reference'
import { componentsCopy } from '../../../messages/components'
import { entityCopy } from '../../../messages/components-entity'

/**
 * A stat the glossary has no entry for, defined in the book's words with
 * the page they are on (E27): a chip or a tile that names it
 * opens this, where a hover `title` says nothing on a phone. A stat the
 * glossary does define links to its entry instead (`factRef`).
 */
export type StatTerm = {
  /** Its address under `TERM_SCHEMA`: `term:cargo-capacity`. */
  key: string
  name: string
  text: string
  /** `Workshop Manual · p.97`. */
  cite: string
}

/** The Peek address space of a term: no dataset schema, so nothing loads. */
export const TERM_SCHEMA = 'term'

const cite = (page: number) => componentsCopy('workshopManualP', { page })

const TERMS: readonly (StatTerm & { names: RegExp })[] = [
  {
    key: 'cargo-capacity',
    names: /cargo ?capacity$/i,
    name: entityCopy('termCargoCapacity'),
    text: bookQuote(
      { source: 'Salvage Union Workshop Manual', page: 97 },
      'A Mech’s Cargo Slots represents how much it can carry. By default a Mech has 6 Cargo Slots.'
    ),
    cite: cite(97)
  },
  {
    key: 'slots-required',
    names: /slots ?required$/i,
    name: entityCopy('termSlotsRequired'),
    text: entityCopy('termSlotsRequiredIs'),
    cite: cite(97)
  },
  {
    key: 'damage',
    names: /^damage$/i,
    name: entityCopy('termDamage'),
    text: [
      bookQuote(
        { source: 'Salvage Union Workshop Manual', page: 240 },
        'If a Mech is hit by any weapon that lists HP damage in its profile rather than SP damage, such as a Pistol or Rifle, it takes half that damage.'
      ),
      bookQuote(
        { source: 'Salvage Union Workshop Manual', page: 241 },
        'If a Pilot is hit by a weapon that deals SP damage, such as a Red Laser, they take 2× that damage.'
      )
    ].join(' '),
    cite: cite(241)
  },
  {
    key: 'training-points',
    names: /^training-points$/i,
    name: entityCopy('termTrainingPoints'),
    text: [
      bookQuote(
        { source: 'Salvage Union Workshop Manual', page: 23 },
        'Training in the Pilot Bay during Downtime provides you with 1 Training Point, which you can spend on new Abilities.'
      ),
      bookQuote(
        { source: 'Salvage Union Workshop Manual', page: 23 },
        'Core Abilities cost 1 Training Point (TP) to train.'
      ),
      bookQuote(
        { source: 'Salvage Union Workshop Manual', page: 23 },
        'Advanced and Hybrid Class Abilities cost 2 Training Points to train.'
      ),
      bookQuote(
        { source: 'Salvage Union Workshop Manual', page: 23 },
        'Legendary Abilities cost 3 Training Points to train.'
      )
    ].join(' '),
    cite: cite(23)
  },
  {
    key: 'inventory',
    names: /^inventory$/i,
    name: entityCopy('termInventory'),
    text: [
      bookQuote(
        { source: 'Salvage Union Workshop Manual', page: 20 },
        'This is the amount of Pilot Equipment, as well as other miscellaneous things found in the wastes, a Pilot can carry.'
      ),
      bookQuote(
        { source: 'Salvage Union Workshop Manual', page: 20 },
        'Each Pilot starts with 6 Inventory Slots.'
      )
    ].join(' '),
    cite: cite(20)
  }
]

/** The term a fact's key names (a book stat's is `book-<its name>`), or none. */
export function statTerm(fact: { key: string }): StatTerm | undefined {
  return TERMS.find(term => term.names.test(fact.key))
}

/** The term at a Peek address's id, or none. */
export function termAt(key: string): StatTerm | undefined {
  return TERMS.find(term => term.key === key)
}

/** What a class's training costs are counted in. */
export const TRAINING_POINTS = TERMS[3] as StatTerm

/** A term's Peek address: `term:<key>`. */
export function termPeekAddress(term: StatTerm): string {
  return `${TERM_SCHEMA}:${term.key}`
}
