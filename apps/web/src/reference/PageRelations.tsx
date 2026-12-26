// A Page's cross-references back (EDL E26, `lib/pageRelations.ts`): one
// Ledger a list with something to compare, links in columns where it is names alone (ledger.md L9, a Page's list), full width under the body, its
// rows' names the links. The tables an entry is rolled on are a short list
// of links in its side column instead (`sideLinksOf`, `lib/pageRelations.ts`). A list of one kind wears that kind's band; a mixed
// one ink, with a Kind column (L9).
import type { CSSProperties } from 'react'
import { Fragment } from 'react'
import { capsLabel, Ledger, Mention, SlabSection } from '../components/index'
import { ReferenceSurface } from '../components/ReferenceSurface'
import { space } from '../design/tokens'
import { cn } from '../lib/cn'
import type { Relation } from '../lib/pageRelations'
import { AT_LEVEL, FITTED_IN, patternsByChassis, relationTone } from '../lib/pageRelations'
import { referenceCopy } from '../messages/reference'

/** The key of a Page's Related rules list (`relationsFor`). */
const RELATED_RULES = 'guides'

/**
 * The patterns a System or Module is fitted in, by their chassis: a common
 * one is in well over a hundred, and a chassis's name on each says little.
 * All of them stand there, in as many columns as fit, never a scroll or "more".
 */
function FittedIn({ relation }: { relation: Relation }) {
  const count = relation.rows.length
  return (
    <section aria-labelledby="fitted-in">
      <div className="su-fitted-in__head">
        <h2 id="fitted-in" className={cn(capsLabel({ size: 'title' }), 'su-fitted-in__title')}>
          {relation.label}
        </h2>
        <span>
          {count === 1 ? referenceCopy('fittedInOne') : referenceCopy('fittedInCount', { count })}
        </span>
      </div>
      <ul className="su-fitted-in">
        {patternsByChassis(relation).map(({ chassis, patterns }) => (
          <li key={chassis.id}>
            <h3 className="su-fitted-in__chassis">{chassis.name}</h3>
            <p className="su-fitted-in__patterns">
              {patterns.map((pattern, index) => (
                <Fragment key={pattern.name}>
                  {index > 0 && ', '}
                  <Mention entityRef={pattern.ref} goes>
                    {pattern.name}
                  </Mention>
                </Fragment>
              ))}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** A list with nothing to compare, names alone: a section of links in columns. */
function LinkColumns({ relation }: { relation: Relation }) {
  return (
    <SlabSection
      as="h2"
      title={relation.label}
      count={relation.key.startsWith(AT_LEVEL) ? relation.rows.length : undefined}
      page
      cards
    >
      <ul className="su-link-columns">
        {relation.rows.map(row => (
          <li key={`${row.ref.id}:${row.ref.pattern ?? ''}`}>
            <Mention entityRef={row.ref} goes>
              {row.name}
            </Mention>
          </li>
        ))}
      </ul>
    </SlabSection>
  )
}

/** Level-1 blocks on a Page sit 12px apart (ruleset §1.7). */
const STACK = {
  display: 'grid',
  gap: space[12],
  minWidth: 0,
  marginTop: space[12]
} satisfies CSSProperties

export function PageRelations({ relations }: { relations: readonly Relation[] }) {
  if (relations.length === 0) return null
  return (
    <ReferenceSurface>
      <div style={STACK}>
        {relations.map(relation => {
          if (relation.key === FITTED_IN) return <FittedIn key={relation.key} relation={relation} />
          const list =
            relation.columns.length === 0 ? (
              <LinkColumns key={relation.key} relation={relation} />
            ) : (
              <Ledger
                key={relation.key}
                reading
                label={relation.label}
                nameLabel={relation.label}
                tone={relationTone(relation)}
                columns={relation.columns}
                rows={relation.rows.map((row, index) => ({
                  id: `${row.ref.id}:${row.ref.pattern ?? ''}:${index}`,
                  name: row.name,
                  entityRef: row.ref,
                  cells: row.cells
                }))}
              />
            )
          // Related rules are the screen's way on: paper prints the entry (RR6-08).
          return relation.key === RELATED_RULES ? (
            <div key={relation.key} data-print="hide">
              {list}
            </div>
          ) : (
            list
          )
        })}
      </div>
    </ReferenceSurface>
  )
}
