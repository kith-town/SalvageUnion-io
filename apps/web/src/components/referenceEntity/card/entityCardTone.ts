import type { EntityDomain, RefEnumSchemaName, RefMetaEntity } from 'salvageunion-reference'
import {
  bayKind,
  classKind,
  entityTone,
  guideTone,
  isAbility,
  schemaDomain
} from 'salvageunion-reference'
import type { Size } from '../../../styles/sizing'

/** The six card domains + `action` — the entity model's (`EntityDomain`). */
type CardDomain = EntityDomain

/* The sizes a card renders at are NOT declared here. They live once, as the
 * app-wide `Size` (`styles/sizing.ts`), and the entity card imports
 * `Size` directly — an alias here would just be the second name that let
 * `head` and `listing` drift apart in the first place. */

export type DomainTone = {
  domain: CardDomain
  /** The domain tone as a CSS colour (`var(--color-mech)`). */
  bg: string | undefined
  /** A guide's tone (rules blue, every guide), which wins over `bg`. */
  bgColor: string | undefined
}

/**
 * A guide's tone as a CSS colour — rules blue for every guide, as its page's
 * band (the entity model's `guideTone`) — or `undefined` for every other
 * entity. The colour behind the token lives in `theme.css`.
 */
export function entityGuideToneColor(entity: RefMetaEntity): string | undefined {
  const token = guideTone(entity)
  return token ? `var(--color-${token})` : undefined
}

/**
 * The tone tokens the entity model paints with (`entityTone`). A token outside
 * this set paints no tone (the card falls back to paper).
 */
const TONE_TOKENS: ReadonlySet<string> = new Set([
  'mech',
  'crawler',
  'adversary',
  'pilot',
  'tier-hybrid',
  'heat',
  'ink-2',
  'wk-line',
  'tl-1',
  'tl-2',
  'tl-3',
  'tl-4',
  'tl-5',
  'tl-6',
  'tl-b',
  'tl-n'
])

/** A tone token as its CSS colour, or `undefined` outside `TONE_TOKENS`. */
function toneColor(token: string): string | undefined {
  return TONE_TOKENS.has(token) ? `var(--color-${token})` : undefined
}

/**
 * The tone resolution: DOMAIN from the exhaustive map, ACCENT from the entity
 * model's tone token (`entityTone`). A guide's tone (rules blue, every guide)
 * comes back as a raw colour (`bgColor`), which wins over the domain tone;
 * every other tone as `bg`, its token's colour.
 */
export function resolveDomainTone(
  schemaName: RefEnumSchemaName,
  entity: RefMetaEntity
): DomainTone {
  const domain = schemaDomain(schemaName) ?? 'glossary'
  const guideColor = entityGuideToneColor(entity)
  if (guideColor) return { domain, bg: undefined, bgColor: guideColor }
  return { domain, bg: toneColor(entityTone(schemaName, entity)), bgColor: undefined }
}

/**
 * The ONE tone resolver for the unified card. Entities resolve to their domain
 * hue / tech-level band. ACTIONS carry no tone of their own — an action is an
 * ink banner (see `isDoEntity`) — so this returns a neutral placeholder.
 */
export function resolveCardTone(
  schemaName: RefEnumSchemaName | 'actions',
  entity: RefMetaEntity
): DomainTone {
  if (schemaName === 'actions') {
    return { domain: 'action', bg: undefined, bgColor: undefined }
  }
  return resolveDomainTone(schemaName, entity)
}

/**
 * The size a NESTED child renders at: compact — nested is at least medium —
 * except inside a mini card, whose children stay mini so a
 * child never outgrows its parent.
 */
export function nestedChildSize(parentSize: Size): Size {
  return parentSize === 'mini' ? 'mini' : 'compact'
}

export type AxisMarker = { label: string; value?: string }

/**
 * The categorical classification axis (Ability Tree · Level, Tech Level) — the
 * card's second axis — as an ORDERED list of pills the card renders in the
 * StampSeam riding the header's top border (each an `xs` horizontal `Stat`).
 * Entity-type-specific:
 *
 * - ABILITIES → ONE combined `[<tree> | <level>]` pill: the tree NAME is the
 *   (black) label cell, the level the value. Tree-only abilities show just the
 *   name; a level with no tree falls back to `[Level | <n>]`.
 * - CLASSES → ONE `[Class | <KIND>]` pill naming which kind of class it is
 *   (BASE / HYBRID / NON-ADVANCEABLE), same `[label | value]` vocabulary as the
 *   pattern card's `[Chassis | Little Sestra]`.
 * - CRAWLER BAYS → ONE `[Bay | Standard]` or `[Bay | Expansion]` pill, from
 *   the stored `expansion` tag.
 * - TECH-LEVEL-ABLE entities (systems/modules/equipment/drones/vehicles — any
 *   entity carrying a `techLevel`) → `[Tech Level | <n>]`.
 * - Everything else → `[]` (just the TYPE stamp, no axis pills).
 *
 * Numeric vitals (SP/EP/Heat/Structure) stay in the header's top-right stat
 * cluster; only this classification axis lives in the header labels.
 */
export function resolveAxisMarkers(entity: RefMetaEntity): AxisMarker[] {
  // An ABILITY carries no pill: its tree rides the type stamp and its
  // level is the banner's tier numeral (`entityStamp`,
  // `tierNumeral`). TECH LEVEL is a header stat.
  if (isAbility(entity)) return []
  // CLASS KIND — WHICH KIND of class it is (base / hybrid / non-advanceable)
  // is the single most load-bearing fact on a class card: a hybrid can't be
  // taken at creation and the Salvager never advances.
  const kind = classKind(entity)
  if (kind) return [{ label: 'Class', value: kind }]
  // BAY KIND for the same reason: whether a bay comes with every Union
  // Crawler or is added in play.
  const bay = bayKind(entity)
  if (bay) return [{ label: 'Bay', value: bay }]
  return []
}
