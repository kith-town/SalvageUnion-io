import { Fragment } from 'react'
import { Tooltip } from '../../atoms/Tooltip'
import type { FactPart } from './factParts'
import { ChipLink } from './Tags'

/**
 * THE QUIET LINE of what an action does: "**Damage 3 HP** · Close Range · Turn
 * action · Ballistic" (chips-and-actions.md E17), its damage in bold and a
 * middle dot between any two facts, on the Reference and on a sheet alike.
 * Text, not chips, so the name leads the card. A trait opens its entry where
 * the line stands outside a link. What a choice or the Tech Level changed
 * wears the modified frame.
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
      {parts.map((part, index) => {
        const text = part.changed ? (
          <span className="su-fact-line__changed">{part.text}</span>
        ) : (
          part.text
        )
        return (
          <Fragment key={`${part.key}-${part.text}`}>
            {index > 0 && ' · '}
            {part.tag ? (
              <ChipLink tag={part.tag} linkable={linkable}>
                {text}
              </ChipLink>
            ) : part.key === 'damage' ? (
              <b>{text}</b>
            ) : part.hint ? (
              <Tooltip content={part.hint}>{text}</Tooltip>
            ) : (
              text
            )}
          </Fragment>
        )
      })}
    </span>
  )
}
