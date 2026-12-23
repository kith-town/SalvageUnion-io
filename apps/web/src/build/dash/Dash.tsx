/**
 * Dash — The sheet dashboard's layout.
 *
 * `Dash` is the grid under the header strip: the main list, and from 64rem
 * what is carried beside it, a third of the page;
 * one below. `DashGroup` is a group in a column: a label on a rule (the
 * `SlabSection`, drawn by the surface's look) over its body. A group's written fields
 * are the library's `Facts`, a long text its `Prose`.
 */

import type { ReactNode } from 'react'
import type { SlabCount } from '../../components/index'
import { Field, SlabSection } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'

export function Dash({
  children,
  side = true
}: {
  children: ReactNode /** A second column beside the main list. */
  side?: boolean
}) {
  return (
    <div className="su-dash" data-side={side ? '' : undefined}>
      {children}
    </div>
  )
}

export function DashColumn({
  children,
  label
}: {
  children: ReactNode
  /** Names the column for assistive tech: "What Mazona does". */
  label?: string
}) {
  return (
    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: a labelled group, not a landmark
    <div role={label ? 'group' : undefined} aria-label={label} className="su-dash__col">
      {children}
    </div>
  )
}

export function DashGroup({
  title,
  tally,
  actions,
  children
}: {
  title: ReactNode
  tally?: ReactNode | SlabCount | readonly SlabCount[]
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <SlabSection
      as="h2"
      title={title}
      count={tally}
      actions={actions}
      bodyClassName="su-dash-group__body"
    >
      {children}
    </SlabSection>
  )
}

/** A line of a unit's story: what it is called, and in Edit how it is written. */
export type StoryLine = {
  key: string
  label: string
  value: string | undefined
  /** Edit's write, the words trimmed; without it the line is typeset, or nothing where empty. */
  onSave?: ((next: string) => void) | undefined
  placeholder?: string
  /** A line of its own words (a name), not a paragraph. */
  short?: boolean
}

/**
 * The sheet's Story page (`?tab=story`), under its strip: the unit's words in
 * full. The picture stands beside them, since a narrow strip has no room for it. Edit writes them here: the strip keeps its height,
 * and a long text gets the room to be written in.
 */
export function DashStory({
  picture,
  lines
}: {
  /** The unit's picture; Edit's has Upload and Remove. */
  picture?: ReactNode
  lines: readonly StoryLine[]
}) {
  const shown = lines.filter(line => line.onSave || (line.value ?? '').trim() !== '')
  return (
    <div className="su-dash">
      <div className="su-dash__col">
        <DashGroup title={buildSheetCopy('story')}>
          <div className="su-story">
            <div className="su-story__picture">{picture}</div>
            <div className="su-story__lines">
              {shown.length === 0 && (
                <p className="su-dash-quiet">{buildSheetCopy('noStoryYet')}</p>
              )}
              {shown.map(({ key, label, value, onSave, placeholder, short = false }) => (
                <Field
                  key={key}
                  label={label}
                  value={value ?? ''}
                  multiline={!short}
                  {...(onSave ? { onSave: (next: string) => onSave(next.trim()) } : {})}
                  {...(placeholder ? { placeholder } : {})}
                />
              ))}
            </div>
          </div>
        </DashGroup>
      </div>
    </div>
  )
}
