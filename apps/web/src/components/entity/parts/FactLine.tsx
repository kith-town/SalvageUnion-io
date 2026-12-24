import { Fragment } from 'react'
import type { FactPart } from './factParts'
import { ChipLink } from './Tags'

/**
 * THE QUIET LINE under an ability's name: "Long action, Close Range". Text, not
 * chips, so the name leads the card; only the cost keeps its mark, on the head
 * (chips-and-actions.md E17). A trait still opens its entry where the line
 * stands outside a link.
 */
export function FactLine({
  parts,
  linkable = false,
  tier = false
}: {
  parts: readonly FactPart[]
  linkable?: boolean
  /** The head leads with a numeral: the line starts under the name, not under it. */
  tier?: boolean
}) {
  if (parts.length === 0) return null
  return (
    <span className="su-fact-line" data-tier={tier ? '' : undefined}>
      {parts.map((part, index) => (
        <Fragment key={part.key}>
          {index > 0 && ', '}
          {part.tag ? (
            <ChipLink tag={part.tag} linkable={linkable}>
              {part.text}
            </ChipLink>
          ) : (
            part.text
          )}
        </Fragment>
      ))}
    </span>
  )
}
