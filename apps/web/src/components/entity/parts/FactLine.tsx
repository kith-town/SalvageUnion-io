import { Fragment } from 'react'
import type { FactPart } from './factParts'
import { ChipLink } from './Tags'

/**
 * THE QUIET LINE of what an action does: "**Damage 3 HP** · Close Range · Turn
 * action · Ballistic" (chips-and-actions.md E17), its damage in bold and a
 * middle dot between any two facts, on the Reference and on a sheet alike.
 * Text, not chips, so the name leads the card. A trait opens its entry where
 * the line stands outside a link.
 */
export function FactLine({
  parts,
  linkable = false
}: {
  parts: readonly FactPart[]
  linkable?: boolean
}) {
  if (parts.length === 0) return null
  return (
    <span className="su-fact-line">
      {parts.map((part, index) => (
        <Fragment key={part.key}>
          {index > 0 && ' · '}
          {part.tag ? (
            <ChipLink tag={part.tag} linkable={linkable}>
              {part.text}
            </ChipLink>
          ) : part.key === 'damage' ? (
            <b>{part.text}</b>
          ) : (
            part.text
          )}
        </Fragment>
      ))}
    </span>
  )
}
