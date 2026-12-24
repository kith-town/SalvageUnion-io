/**
 * What an entity's PAGE says around its body: the
 * stamps on its chapter band, and its printings on its foot band.
 *
 * The card at `presentation="page"` hands its title to the page's
 * `ChapterBand` and its footer to the page's `ChapterFoot`. Those two are the
 * app's chrome, so the app renders them, but what they SAY is the card's: the
 * kind (for screen readers: never a stamp, E9), the header's tier numeral and
 * TL, and the identity footer's provenance. Every chip the entity carries
 * (E17: its action type, its facts, its traits and its cost) rides the band
 * too, so the page body holds none. Reading them
 * off the entity model
 * (`toEntityModel`), which the card's helpers read too, keeps a page from
 * describing an entity differently from its own card.
 */

import type { EntityModel, RefMetaEntity, RefObjectAnyPattern } from 'salvageunion-reference'
import { isChassis, toEntityModel } from 'salvageunion-reference'
import { referenceEntityCopy } from '../../../messages/components-reference-entity'
import type { StatItem } from '../../containers/statsBarTypes'
import type { FactPart, TagItem } from '../../entity'
import { actionTypeStamps, costCell, factCells, factParts, traitTags } from '../../entity'
import type { BookStat } from '../referenceEntityStatsConfig'
import type { EntityRelation } from './abilityTreeRelations'
import { abilityTreeRelations } from './abilityTreeRelations'

export type EntityPageMeta = {
  /**
   * The kind, "Chassis", "Ability · Hacking Tree": the title's screen
   * reader text (`KindLabel`), never a stamp on the head nor on the foot (E9).
   * A pattern's is "Pattern".
   */
  typeLabel?: string
  /** The Tech Level, as the header's TL cell reads it. */
  techLevel?: string
  /**
   * The book's stat cells the band carries, Tech Level among them in the
   * book's order (Slots Required, Tech Level, Salvage Value). A chassis and
   * its patterns carry only their Tech Level and Salvage Value here: the rest
   * lead the page body, inline (`pageBodyStats`).
   */
  stats: BookStat[]
  /** An ability's tier numeral (its level in the tree). */
  numeral?: string
  /** The action type stamps ("Turn Action") the band carries. */
  actionTypes: string[]
  /**
   * The facts beyond the book's stats, label first: an action's range and
   * damage, a datavalue (`RNG | Close`).
   */
  facts: StatItem[]
  /**
   * The Page's quiet line under its title: an ability's level, the action
   * type, the range and the traits, in words ("Level 1, Turn action, Close
   * Range"). Its figures stay chips.
   */
  line: FactPart[]
  /** The traits (`[Hot | 2]`), linking to their entries. */
  tags: TagItem[]
  /** What it is linked to: an ability's tree and its neighbours (`TREE | Leadership`). */
  relations: EntityRelation[]
  /** The read cost the band carries ("1 AP" as value and currency), last. */
  cost?: { value: string; currency: string }
  /**
   * Where it is printed, for the foot's one citation line: the book and page,
   * then each reprint ("Starter Set (PC)", p.26).
   */
  printings: { book: string; page?: number; source?: string }[]
}

/** The model's facts the band does not already state as a book stat. */
function isOwnStat(key: string): boolean {
  // `tech-level` and the `ref-stat-*` stats (`lib/view/parts/facts.ts`) are
  // the band's `bookStats` under their full names; what is left are the facets.
  return key === 'tech-level' || key.startsWith('ref-stat-')
}

/**
 * A chassis (its patterns' pages too) keeps its stats in the page body, but
 * for its provenance, Tech Level and Salvage Value, which ride the band
 * beside the title as every other page's do.
 */
function statsInBody(entity: RefMetaEntity): boolean {
  return isChassis(entity)
}

/** Whether a book stat rides a chassis page's band, out of its body: its provenance. */
function isBandStat(stat: BookStat): boolean {
  return stat.group === 'provenance'
}

/**
 * A page's band spells a lettered Tech Level out, as it spells every label out:
 * "TECH LEVEL | BIO-CHASSIS" on a bio-chassis, never a bare "B". Class-granted
 * gear's fact already reads "CL", Crawler Level (`techLevelFact`).
 */
function spelledTechLevel(value: string, entity: RefMetaEntity): string {
  if (value === 'N') return 'Nanite'
  if (value !== 'B') return value
  return statsInBody(entity) ? 'Bio-Chassis' : 'Bio-Tech'
}

function bookStatsOf(model: EntityModel, entity: RefMetaEntity): BookStat[] {
  return model.bookStats.map(fact => ({
    key: fact.key,
    label: fact.label,
    shortLabel: fact.short,
    value: fact.key === 'tech-level' ? spelledTechLevel(String(fact.value), entity) : fact.value,
    ...(fact.group ? { group: fact.group } : {}),
    ...(fact.hint ? { hoverText: fact.hint } : {})
  }))
}

/** The stats that lead a page's body, inline: a chassis's, less its Tech Level and Salvage Value; nothing else's. */
export function pageBodyStats(entity: RefMetaEntity): BookStat[] {
  return statsInBody(entity)
    ? bookStatsOf(toEntityModel(entity), entity).filter(stat => !isBandStat(stat))
    : []
}

/**
 * A chassis's book stats in the stat order (§2.6: TL, SV, SP, EP, Sys, Mod,
 * Heat, Cargo), for its Page's stat column (`CardPage`). Every other Page's
 * stats ride its band, so its body repeats none.
 */
export function pageStatLine(entity: RefMetaEntity): BookStat[] {
  if (!statsInBody(entity)) return []
  // The numeral's frame holds a letter, not a word: a Bio-Chassis reads `B`.
  return bookStatsOf(toEntityModel(entity), entity).map(stat =>
    stat.key === 'tech-level' ? { ...stat, value: String(stat.value).charAt(0) } : stat
  )
}

/** Which edition of a book the Reference is written from. */
function edition(entity: RefMetaEntity): StatItem[] {
  return 'version' in entity && entity.version
    ? [{ key: 'edition', label: referenceEntityCopy('edition'), value: String(entity.version) }]
    : []
}

/** The one fact beyond the stats the quiet line says in words. */
export const RANGE = 'range'

/** What an entity's page says around its body, read off its entity model. */
export function resolveEntityPageMeta(
  entity: RefMetaEntity,
  pattern?: RefObjectAnyPattern
): EntityPageMeta {
  const model = toEntityModel(entity, undefined, { pattern })
  const cost = model.cost ? costCell(model.cost) : undefined
  return {
    typeLabel: model.kind.stamp,
    techLevel: model.techLevel != null ? String(model.techLevel) : undefined,
    // A chassis's stats (and its patterns') are tiles at the head of its
    // body (`pageStatLine`); every other Page's ride its band as stamps.
    stats: statsInBody(entity) ? [] : bookStatsOf(model, entity),
    numeral: model.tier,
    actionTypes: actionTypeStamps(model.actionType, model.mechActionType),
    facts: [
      ...edition(entity),
      ...factCells(
        model.facts.filter(fact => !isOwnStat(fact.key)),
        [],
        'full'
      )
    ],
    line: [
      ...(model.tier
        ? [{ key: 'level', text: referenceEntityCopy('levelNamed', { level: model.tier }) }]
        : []),
      ...factParts({ ...model, facts: model.facts.filter(fact => fact.key === RANGE) })
    ],
    tags: traitTags(model.traits),
    relations: pattern ? [] : abilityTreeRelations(entity),
    ...(cost
      ? { cost: { value: cost.value ?? cost.label, currency: cost.value ? cost.label : '' } }
      : {}),
    printings: model.cite.printings
  }
}
