/**
 * A wizard's Review, in groups (ruleset §3.7, EDL E3): each under its heading
 * with an Edit that goes back to the step it was filled in on, its facts as
 * label and value rows in the words as they were typed. Lists of entities are
 * `ReviewLedger`s beside them; `RecapMinis` is the pickers' own "Your picks".
 */

import type { CSSProperties, ReactNode } from 'react'
import { useId } from 'react'
import type { RefMetaEntity } from 'salvageunion-reference'
import { Facts } from '../../components/app'
import { capsLabel, Entity, InlineRef, SlabSection, tokens } from '../../components/index'
import { cn } from '../../lib/cn'
import { buildWizardCopy } from '../../messages/build-wizard'

/** A list under its Slab, the full column wide. */
const SECTION = { alignSelf: 'stretch', marginTop: tokens.space[8] } satisfies CSSProperties

const TITLE = cn('su-wiz-review__title', capsLabel({ weight: 'bold' }))

/** Back to the step a group was filled in on, named for what it edits. */
export function EditStep({ what, onEdit }: { what: string; onEdit: () => void }) {
  return (
    <InlineRef
      className="su-wiz-review__edit"
      aria-label={buildWizardCopy('editWhat', { what })}
      data-print="hide"
      onOpen={onEdit}
    >
      {buildWizardCopy('edit')}
    </InlineRef>
  )
}

/** One fact: what it is, and what was chosen or typed. */
type ReviewRow = { label: string; value: ReactNode; required?: boolean }

/**
 * One step's facts under its heading. A required one left empty reads
 * "Required" in the danger ink; an optional empty one is left out, as a read
 * sheet leaves it.
 */
export function ReviewGroup({
  title,
  onEdit,
  rows
}: {
  title: string
  onEdit: () => void
  rows: readonly ReviewRow[]
}) {
  const id = useId()
  return (
    <section aria-labelledby={id}>
      <div className="su-wiz-review__head">
        <h3 id={id} className={TITLE}>
          {title}
        </h3>
        <EditStep what={title} onEdit={onEdit} />
      </div>
      <Facts
        caps={false}
        className="su-wiz-review__rows"
        itemClassName="su-wiz-review__row"
        facts={rows.map(({ label, value, required }) => {
          const missing = required && (value === null || value === undefined || value === '')
          return {
            key: label,
            label,
            value: missing ? buildWizardCopy('required') : value,
            empty: missing
          }
        })}
      />
    </section>
  )
}

/**
 * A list of entities under its Slab, as Minis one a line, each opening and
 * Peeking its entity; `empty` says what an empty list means ("None").
 */
export function RecapMinis({
  label,
  entities,
  empty = 'None'
}: {
  label: string
  entities: readonly RefMetaEntity[]
  empty?: string
}) {
  const count = entities.length
  return (
    <SlabSection
      title={label}
      aria-label={label}
      count={count === 0 ? empty : undefined}
      style={SECTION}
    >
      {count > 0 && (
        <ul className="su-entity-mini-list">
          {entities.map((entity, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a build may pick the same entity twice
            <li key={`${entity.id}-${index}`}>
              <Entity size="mini" context="loadout" entity={entity} mode={{ kind: 'link' }} />
            </li>
          ))}
        </ul>
      )}
    </SlabSection>
  )
}
