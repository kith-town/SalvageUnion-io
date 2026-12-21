import type { ReactNode } from 'react'
import { useMemo } from 'react'
import type { RefEntity, RefMetaEntity, RefObjectAnyPattern } from 'salvageunion-reference'
import {
  entityRef,
  firstParagraphText,
  isBioTitanPattern,
  normalizePatternName,
  toEntityModel
} from 'salvageunion-reference'
import { Box } from '../../containers/Box'
import { Head, paintFor } from '../../entity'
import { Entity } from '../../entity/Entity'
import { useEntitySurface } from '../../entity/entitySurfaceContext'
import { TraitProse } from '../../TraitProse'
import { quotePatternName } from '../pattern/quotePatternName'
import type { Down } from './cardChrome'
import { conditionOf } from './cardChrome'
import { labelChips } from './labelChips'
import { isLegalStartingPatternOf } from './legalStartingPattern'
import { PatternLoadout } from './PatternLoadout'
import { PatternUniques } from './PatternUniques'
import type { NestedCard, ReferenceCardEntity } from './referenceEntityCardTypes'
import { resolvePatternDrones, resolvePatternGroups } from './resolveNestedEntities'

/**
 * A pattern's page, where the surface has routes (the reference site's `hrefFor`): the
 * pattern's ref is its host's under the host's own schema, read off the
 * pattern's shape, so a host handed across an island boundary without its
 * `schemaName` still links. Undefined elsewhere (the app's patterns have no
 * pages), so the row stays inert rather than linking to nowhere.
 */
function usePatternHref(chassis: ReferenceCardEntity, pattern: RefObjectAnyPattern) {
  const { hrefFor } = useEntitySurface()
  const host = entityRef(chassis as RefMetaEntity)
  const schemaName = isBioTitanPattern(pattern) ? 'bio-titans' : 'chassis'
  return hrefFor({ ...host, schemaName, pattern: pattern.name })
}

/** A contentful pattern Mini under its host shows its description alone: not
 * its host's art, prose or CHASSIS marker, nor its loadout, actions or drones. */
const DESCRIPTION_ONLY = {
  patterns: true,
  actions: true,
  content: true,
  image: true,
  axisMarkers: true,
  nested: true
} as const

const READ = { kind: 'read' } as const

/**
 * `PatternListRow` — one entry of a host card's (a chassis's or a
 * Bio-Titan's) Patterns list: the pattern's Mini, running the list's full
 * width. A pattern the book describes (or a legal starting pattern, which
 * closes on the book's sentence for it) is a CONTENTFUL Mini, its head and
 * then that description alone (R39); its loadout and a
 * Bio-Titan pattern's actions stay its Peek's and its Page's. Its name is the
 * link to the pattern's Page (`CardTitleLink`), so the prose's own links never
 * nest inside another.
 *
 * A pattern with no description is a header-only link Mini, a real `<a>`:
 * a pattern page is a page like any other entity's, so the entry has to open
 * in a new tab on middle-click, show its destination on hover, and be
 * followable by a crawler.
 *
 * On a surface with no routes (any app whose patterns have no pages) the row
 * renders inert, not a link to nowhere.
 */
function PatternListRow({
  chassis,
  chassisName,
  pattern,
  depth,
  hostDown,
  NestedCard
}: {
  chassis: ReferenceCardEntity
  chassisName: string
  pattern: RefObjectAnyPattern
  depth: number
  hostDown?: Down
  NestedCard: NestedCard
}) {
  const href = usePatternHref(chassis, pattern)
  if (pattern.content?.length || isLegalStartingPatternOf(pattern)) {
    return (
      <NestedCard
        data={chassis}
        pattern={pattern}
        size="mini"
        depth={depth}
        hostDown={hostDown}
        hide={DESCRIPTION_ONLY}
      />
    )
  }
  const condition = hostDown ? conditionOf(hostDown) : undefined
  return (
    <Entity
      size="mini"
      context="browse"
      entity={chassis as RefMetaEntity}
      pattern={pattern}
      instance={{ title: quotePatternName(pattern.name), ...(condition ? { condition } : {}) }}
      mode={
        href
          ? {
              kind: 'link',
              href,
              attrs: {
                'aria-label': `${normalizePatternName(pattern.name)} — ${chassisName} pattern`
              }
            }
          : READ
      }
    />
  )
}

/** BASIC HOST CARD → the list of its patterns, each its Mini (contentful
 * where the book describes it). A Page lists them as one Ledger instead
 * (`PatternLedger`). */
export function PatternList({
  chassis,
  chassisName,
  patterns,
  depth,
  hostDown,
  NestedCard
}: {
  chassis: ReferenceCardEntity
  chassisName: string
  patterns: RefObjectAnyPattern[]
  /** The depth the Minis render at (the host's + 1). */
  depth: number
  hostDown: Down
  NestedCard: NestedCard
}) {
  return (
    <ul className="su-entity-mini-list">
      {patterns.map(pat => (
        <li key={pat.name}>
          <PatternListRow
            chassis={chassis}
            chassisName={chassisName}
            pattern={pat}
            depth={depth}
            hostDown={hostDown}
            NestedCard={NestedCard}
          />
        </li>
      ))}
    </ul>
  )
}

/**
 * One pattern at level 1, through the forms (hard rule R7): the
 * Compact's frame (`Box`, which stands in `CompactFrame`) under the Compact's
 * `Head` in the host's tone, the pattern's quoted name on its cut-out, then
 * the paper body: the pattern's opening paragraph as prose (a lead is an
 * index's, E11), and under it what the pattern changes: its loadout, Systems
 * beside Modules, one full-width Mini a line with its TL at the column's
 * edge (`PatternLoadout`), or the actions a Bio-Titan pattern adds
 * (`PatternUniques`).
 *
 * It is how a player's pattern reads while they save it (`SavePatternDialog`):
 * `edit` swaps the name for its field and the prose for its own, and
 * `homebrew` puts the HOMEBREW stamp among its chips (ruleset §3.9). A Page's
 * patterns are a Ledger (`PatternLedger`), a line each.
 */
export function PatternListing({
  chassis,
  chassisName,
  pattern,
  host,
  homebrew = false,
  edit
}: {
  chassis: ReferenceCardEntity
  chassisName: string
  pattern: RefObjectAnyPattern
  host: PatternRowsHost
  /** A player made it: the HOMEBREW stamp among its chips. */
  homebrew?: boolean
  /**
   * Edit: the name's field, in its cut-out, and the description's, in the prose's place.
   * `summary` sits under them, above the loadout: what is being saved and its button,
   * reachable before the rules cards (r3 L5).
   */
  edit?: { name: ReactNode; description: ReactNode; summary?: ReactNode }
}) {
  const surface = useEntitySurface()
  const model = useMemo(
    () => toEntityModel(chassis as RefEntity, undefined, { pattern }),
    [chassis, pattern]
  )
  const name = normalizePatternName(pattern.name)
  const description = firstParagraphText(pattern.content)
  // Its drones leave the groups: each carries its own loadout, listed under it.
  const loadout = useMemo(
    () => resolvePatternGroups(pattern).filter(group => group.label !== 'Drones'),
    [pattern]
  )
  const drones = useMemo(() => resolvePatternDrones(pattern), [pattern])
  const paint = paintFor(model.tone, { down: host.hostDown, texture: surface.texture })
  // The book's starting builds wear their stamp on the row as on the card, a
  // player's its HOMEBREW stamp: a chip of the head's strip, at its Size (`labelChips`).
  const legalStartingPattern = isLegalStartingPatternOf(pattern)
  const chips =
    legalStartingPattern || homebrew
      ? labelChips(
          { seal: undefined, axisMarkers: [], legalStartingPattern, userMade: homebrew },
          'mini'
        )
      : undefined
  // The name on the paper cut-out (`Head`'s): the body below is paper.
  const head = <Head title={`“${name}”`} titleContent={edit?.name} paint={paint} chips={chips} />
  return (
    <Box
      // The frame wears the head's paint (R38).
      frameColor={paint.background}
      head={head}
    >
      {edit
        ? edit.description
        : description && (
            <TraitProse as="p" className="su-pattern-rows__prose" text={description} />
          )}
      {edit?.summary}
      {(loadout.length > 0 || drones.length > 0) && (
        <PatternLoadout
          groups={loadout}
          drones={drones}
          sectionAs={undefined}
          hostDown={host.hostDown}
          owner={name}
        />
      )}
      <PatternUniques
        className="su-pattern-rows__unique"
        pattern={pattern}
        hostDown={host.hostDown}
        hostName={chassisName}
        chassisName={host.chassisName}
      />
    </Box>
  )
}

/** What a pattern's listing needs to render its uniques. */
type PatternRowsHost = {
  hostDown: Down
  chassisName: string | undefined
}
