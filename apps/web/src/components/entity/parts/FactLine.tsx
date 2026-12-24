import { Fragment } from 'react'
import type { ActionFacts, FactPart } from './factParts'
import { ChipLink } from './Tags'

/** Facts and traits, a comma apart; a trait's word opens its entry where it may. */
function Parts({ parts, linkable }: { parts: readonly FactPart[]; linkable: boolean }) {
  return parts.map((part, index) => (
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
  ))
}

/**
 * An action's own line on its card at reading size (`actionFacts`): its damage
 * in bold, then each fact a middle dot apart, its traits as one list.
 */
export function ActionFactLine({
  facts: { damage, facts, traits },
  linkable = false
}: {
  facts: ActionFacts
  linkable?: boolean
}) {
  const runs = [
    damage && <b key="damage">{damage}</b>,
    ...facts.map(part => <Fragment key={part.key}>{part.text}</Fragment>),
    traits.length > 0 && <Parts key="traits" parts={traits} linkable={linkable} />
  ].filter(Boolean)
  if (runs.length === 0) return null
  return (
    <span className="su-fact-line">
      {runs.map((run, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed run of facts, never reordered
        <Fragment key={index}>
          {index > 0 && ' · '}
          {run}
        </Fragment>
      ))}
    </span>
  )
}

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
      <Parts parts={parts} linkable={linkable} />
    </span>
  )
}
