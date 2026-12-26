import type { RefMetaEntity } from 'salvageunion-reference'
import { damageLed, rangeWords } from '../../../lib/factWords'
import { referenceEntityCopy } from '../../../messages/components-reference-entity'
import type { StatItem } from '../../containers/statsBarTypes'
import type { FactPart, TagItem } from '../../entity'
import { spelledTechLevel } from './entityPage'
import type { CardFacetCell, SplitFacets } from './facetSplit'

/** A head's stat in words; a stat with no entry reads "12 SP". */
const STAT_WORDS: Record<string, (value: string) => string> = {
  SLOTS: value =>
    value === '1'
      ? referenceEntityCopy('slotNamed')
      : referenceEntityCopy('slotsNamed', { count: value }),
  SYS: count => referenceEntityCopy('systemSlotsNamed', { count }),
  MODS: count => referenceEntityCopy('moduleSlotsNamed', { count }),
  SV: value => referenceEntityCopy('salvageValueNamed', { value })
}

/** "Tech 3"; a lettered level by its name ("Bio-Tech", "Crawler Level 3+"). */
const techWords = (value: string, entity: RefMetaEntity): string =>
  /^\d/.test(value)
    ? referenceEntityCopy('techNamed', { level: value })
    : value.startsWith('CL')
      ? value.replace('CL', referenceEntityCopy('crawlerLevel'))
      : spelledTechLevel(value, entity)

const statPart = (stat: StatItem, entity: RefMetaEntity): FactPart => {
  const value = String(stat.value ?? '')
  const words = STAT_WORDS[stat.label.toUpperCase()]
  return {
    key: stat.key,
    text:
      stat.key === 'tech-level'
        ? techWords(value, entity)
        : words
          ? words(value)
          : `${value} ${stat.label}`,
    hint: stat.hoverText,
    changed: stat.state === 'modified'
  }
}

const inSentence = (stamp: string): string => stamp.replace(/ Action\b/, ' action')

/** The measures the line words and leads with, whether the data files one as a fact or a trait. */
const MEASURES: Record<string, (value: string) => string> = {
  damage: damageLed,
  range: rangeWords
}

const measured = (key: string, name: string, value: string): Pick<FactPart, 'key' | 'text'> => {
  const measure = name.toLowerCase()
  const words = value === '' ? undefined : MEASURES[measure]
  return words
    ? { key: measure, text: words(value).trim() }
    : { key, text: `${name} ${value}`.trim() }
}

const factPart = (cell: CardFacetCell): FactPart => ({
  ...measured(cell.key, cell.label, cell.value == null ? '' : String(cell.value)),
  changed: !!cell.facet?.modified || !!cell.borderColor
})

const tagPart = (tag: TagItem): FactPart => {
  const part = measured(tag.key, tag.name, tag.param ?? '')
  return { ...part, changed: tag.modified, ...(part.key === tag.key ? { tag } : {}) }
}

/**
 * A framed card's quiet line: its Damage first, its range, its action type,
 * its other facts and traits, then its own stats (E17), as every action's line
 * reads (`factParts`).
 */
export function cardLine(
  cells: readonly CardFacetCell[],
  facets: SplitFacets,
  stats: readonly StatItem[],
  entity: RefMetaEntity
): FactPart[] {
  const facts = [
    ...cells.filter(cell => facets.facts.some(fact => fact.key === cell.key)).map(factPart),
    ...facets.tags.map(tagPart)
  ]
  const leads = Object.keys(MEASURES).flatMap(key => facts.filter(part => part.key === key))
  return [
    ...leads,
    ...facets.stamps.map(stamp => ({ key: stamp, text: inSentence(stamp) })),
    ...facts.filter(part => !leads.includes(part)),
    ...stats.map(stat => statPart(stat, entity))
  ]
}
