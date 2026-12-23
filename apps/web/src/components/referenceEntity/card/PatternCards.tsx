// A host's patterns on its Page as full cards, two across (Jrvs, Dec 23): each
// a head on the page's colour with the pattern's name cut out of it, the link
// to its Page, Starting its only stamp; then the book's words for it, and what
// it changes said whole, a line a kind (a mech's Systems and Modules, each
// drone by the name the pattern gives it; the actions a Bio-Titan's pattern
// adds), each part a Mention of its entry, whose Page lists the pattern back
// (EDL E26). No foot (L6): each pattern's Page cites it.
import type { ElementType, ReactNode } from 'react'
import { Fragment } from 'react'
import type { RefMetaEntity, RefObjectAnyPattern } from 'salvageunion-reference'
import {
  entityRef,
  firstParagraphText,
  isBioTitanPattern,
  nameToSlug,
  SalvageUnionReference,
  toEntityModel
} from 'salvageunion-reference'
import { computeMechCapacity } from 'salvageunion-reference/rules'
import { referenceEntityCopy } from '../../../messages/components-reference-entity'
import { Stat } from '../../atoms/Stat'
import { SlabSection } from '../../containers/SlabSection'
import { Mention } from '../../entity/forms/Mention'
import { TraitProse } from '../../TraitProse'
import { quotePatternName } from '../pattern/quotePatternName'
import { isLegalStartingPatternOf, LEGAL_STARTING_PATTERN_NOTE } from './legalStartingPattern'
import type { ReferenceCardEntity } from './referenceEntityCardTypes'

type Part = { name: string; count?: number; schema: 'systems' | 'modules' | 'drones'; ref?: string }

/** A part as the line names it, a multiple counted ("Rigging Arm ×2"), its entry a Mention. */
function partOf({ name, count, schema, ref }: Part): ReactNode {
  const label = count && count > 1 ? `${name} ×${count}` : name
  const entry = SalvageUnionReference.isLoaded(schema)
    ? SalvageUnionReference.getByNameIn(schema, ref ?? name)
    : undefined
  return entry ? <Mention entityRef={entityRef(entry as RefMetaEntity)}>{label}</Mention> : label
}

/** Parts as one line: "Escape Hatch, Rigging Arm ×2". */
function lineOf(parts: readonly Part[]): ReactNode {
  return parts.map((part, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: a fixed line; position is identity
    <Fragment key={index}>
      {index > 0 && ', '}
      {partOf(part)}
    </Fragment>
  ))
}

/** What a pattern changes on its host, a line a kind: its Systems, Modules and drones, or the actions it adds. */
function changesOf(pattern: RefObjectAnyPattern): { label: string; line: ReactNode }[] {
  if (isBioTitanPattern(pattern)) {
    const actions = pattern.actions ?? []
    return actions.length > 0
      ? [{ label: referenceEntityCopy('actions'), line: actions.join(', ') }]
      : []
  }
  const kinds: { label: string; parts: Part[] }[] = [
    {
      label: referenceEntityCopy('systems'),
      parts: (pattern.systems ?? []).map(part => ({ ...part, schema: 'systems' }))
    },
    {
      label: referenceEntityCopy('modules'),
      parts: (pattern.modules ?? []).map(part => ({ ...part, schema: 'modules' }))
    },
    {
      label: referenceEntityCopy('drones'),
      parts: (pattern.drones ?? []).map(drone => ({
        name: drone.name,
        schema: 'drones',
        ...(drone.ref ? { ref: drone.ref } : {})
      }))
    }
  ]
  return kinds.flatMap(({ label, parts }) =>
    parts.length > 0 ? [{ label, line: lineOf(parts) }] : []
  )
}

/** The pattern's build, as the capacity rules read it. */
function buildOf(chassisName: string, pattern: RefObjectAnyPattern) {
  const copies = (parts: readonly { name: string; count?: number | undefined }[] = []) =>
    parts.flatMap(part => new Array<string>(part.count ?? 1).fill(nameToSlug(part.name)))
  const mech = isBioTitanPattern(pattern) ? { systems: [], modules: [] } : pattern
  return {
    chassisRef: nameToSlug(chassisName),
    systems: copies(mech.systems),
    modules: copies(mech.modules)
  }
}

const capacityOf = (build: ReturnType<typeof buildOf>) =>
  computeMechCapacity({
    chassisRef: build.chassisRef,
    systems: build.systems.map(ref => ({ ref })),
    modules: build.modules.map(ref => ({ ref }))
  })

/** Whether the book prints this pattern over its chassis's slots (`AS_PRINTED_OVERFLOW`). */
function printedOver(chassisName: string, pattern: RefObjectAnyPattern): boolean {
  if (isBioTitanPattern(pattern)) return false
  const loaded = (['chassis', 'systems', 'modules'] as const).every(schema =>
    SalvageUnionReference.isLoaded(schema)
  )
  return loaded && capacityOf(buildOf(chassisName, pattern)).asPrinted !== undefined
}

export function PatternCards({
  chassis,
  patterns,
  as: heading
}: {
  chassis: ReferenceCardEntity
  patterns: RefObjectAnyPattern[]
  /** The names' heading element on a page (`h3` under the section's). */
  as?: ElementType | undefined
}) {
  const model = toEntityModel(chassis as RefMetaEntity)
  const host = entityRef(chassis as RefMetaEntity)
  return (
    <ul
      className="su-grid su-pattern-cards"
      aria-label={referenceEntityCopy('patternsOf', { name: model.title })}
    >
      {patterns.map(pattern => {
        const words = firstParagraphText(pattern.content)
        const changes = changesOf(pattern)
        return (
          <li key={pattern.name}>
            <SlabSection
              as={heading}
              title={
                <Mention
                  goes
                  entityRef={{
                    ...host,
                    schemaName: isBioTitanPattern(pattern) ? 'bio-titans' : 'chassis',
                    pattern: pattern.name
                  }}
                >
                  {quotePatternName(pattern.name)}
                </Mention>
              }
              actions={
                isLegalStartingPatternOf(pattern) && (
                  <Stat
                    label={referenceEntityCopy('starting')}
                    hoverText={LEGAL_STARTING_PATTERN_NOTE}
                    size="mini"
                  />
                )
              }
              page
              panel
              className="su-pattern-card"
              bodyClassName="su-pattern-card__body"
            >
              {words && <TraitProse as="p" className="su-pattern-card__words" text={words} />}
              {changes.length > 0 && (
                <ul className="su-pattern-card__loadout">
                  {changes.map(({ label, line }) => (
                    <li key={label}>
                      <span className="su-pattern-card__kind">{label}</span>{' '}
                      <span className="su-pattern-card__parts">{line}</span>
                    </li>
                  ))}
                </ul>
              )}
              {/* A total the book prints over its limit is the book's own: the
                  note sits on the pattern it describes (r4 E16). */}
              {printedOver(model.title, pattern) && (
                <p className="su-pattern-card__note">
                  {`${referenceEntityCopy('overItsLimit')} ${referenceEntityCopy('asPrintedInTheBook')}`}
                </p>
              )}
            </SlabSection>
          </li>
        )
      })}
    </ul>
  )
}
