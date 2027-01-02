/**
 * The usual lookups: the rules a table reaches for mid-session ("At the
 * table", the Reference's home and the empty search page), and the
 * Reference's chapters. Build-time only: it reads the ORM.
 */
import type { RefEnumSchemaName } from 'salvageunion-reference'
import { getEntitySlug, SalvageUnionReference } from 'salvageunion-reference'
import type { ContentsRow } from '../components/index'
import { pagesCopy } from '../messages/reference-pages'
import { buildChapters } from './chapters'
import { itemHref } from './entityHref'
import './gameData'

const AT_THE_TABLE: { schema: RefEnumSchemaName; name: string; label: string }[] = [
  { schema: 'roll-tables', name: 'Core Mechanic', label: pagesCopy('theCoreMechanic') },
  { schema: 'guides', name: 'Heat', label: pagesCopy('heat') },
  { schema: 'guides', name: 'Mech Damage', label: pagesCopy('mechDamage') },
  { schema: 'guides', name: 'Tough Choices', label: pagesCopy('toughChoices') },
  { schema: 'guides', name: 'Salvaging', label: pagesCopy('salvaging') }
]

/** The rules a table reaches for, each with its page in the book; one the dataset no longer has is left out. */
export function atTheTable(): ContentsRow[] {
  return AT_THE_TABLE.flatMap(({ schema, name, label }): ContentsRow[] => {
    const entity = SalvageUnionReference.findIn(schema, e => e.name === name)
    if (!entity) return []
    const page = 'page' in entity && typeof entity.page === 'number' ? entity.page : undefined
    return [
      {
        label,
        href: itemHref(schema, getEntitySlug(entity)),
        ...(page !== undefined ? { page: `p.${page}` } : {})
      }
    ]
  })
}

/** The Reference's chapters, a row each. */
export function browseTheReference(): ContentsRow[] {
  return buildChapters().map(({ title, href }) => ({ label: title, href }))
}
