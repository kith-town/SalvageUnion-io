import { createContext, useContext } from 'react'
import type { EntityRef } from 'salvageunion-reference'
import { InsidePeekContext } from '../atoms/insidePeek'
import type { Down } from '../referenceEntity/card/cardChrome'
import { conditionOf } from '../referenceEntity/card/cardChrome'

export { InsidePeekContext }

/** Whether the subtree is inside a Peek (`InsidePeekContext`). */
export function useInsidePeek(): boolean {
  return useContext(InsidePeekContext)
}

/**
 * The attribute a Peek TRIGGER carries: its entity's address. One host per page
 * (`PeekHost`) listens for it on the whole document, so a trigger costs one
 * attribute, renders the same on the server, and works in static HTML.
 */
export const PEEK_ATTRIBUTE = 'data-peek'

/**
 * Set on a button with nothing else to do: its press opens its Peek at once,
 * as focus does. And on a reference TERM that links to its entry (a Mention,
 * a Tag: E27): its press follows the link like any other, its Peek is hover's
 * and focus's, and the plate offers Open page (`peekController`, `PeekPopup`).
 */
export const PEEK_PRESS_ATTRIBUTE = 'data-peek-press'

/** Set on a trigger whose entity is damaged (`damaged`) or destroyed
 * (`destroyed`): its Peek is down the same way. */
export const PEEK_DOWN_ATTRIBUTE = 'data-peek-down'

/**
 * The form a Peek opens at (EDL E23): one below the form its trigger sits in.
 * From a Page, a Full card or bare prose it is a Compact contentful; from a
 * Compact or a Mini (a Compact's self-Peek, a Mention in its prose) a
 * contentful Mini, the floor.
 */
export type PeekSize = 'compact' | 'mini'

/**
 * The size a Peek opened in this subtree takes. Every Compact and Mini form
 * (`Entity`) and every compact card (`ReferenceEntityCard` below Full) sets it
 * to `mini`; outside them it is `compact`.
 */
export const PeekSizeContext = createContext<PeekSize>('compact')

/**
 * Set where a trigger must not Peek: a picker's list, whose opened Page beside
 * it is the read, so a card over the list would only hide the next entry.
 */
export const PeekOffContext = createContext(false)

/** Set on a trigger whose Peek opens as a Mini (`PeekSizeContext`). */
export const PEEK_SIZE_ATTRIBUTE = 'data-peek-size'

/** A ref's address as a trigger carries it: `schema:id`. */
function peekAddress(ref: EntityRef): string {
  return `${ref.schemaName}:${ref.id}`
}

/** The schema and id a trigger's address names, or `undefined` for a malformed one. */
export function parsePeekAddress(
  address: string | null | undefined
): { schemaName: string; id: string } | undefined {
  if (!address) return undefined
  const at = address.indexOf(':')
  if (at <= 0 || at === address.length - 1) return undefined
  return { schemaName: address.slice(0, at), id: address.slice(at + 1) }
}

/** A Peek trigger's attributes: its address and whether it is down, or nothing. */
export type PeekAttrs = {
  [PEEK_ATTRIBUTE]?: string
  [PEEK_DOWN_ATTRIBUTE]?: 'damaged' | 'destroyed'
  [PEEK_SIZE_ATTRIBUTE]?: 'mini'
}

/**
 * A linked term's attributes (E27): its Peek's, and that it is a term.
 * A trigger with no Peek (inside one, a synthetic ref) is a plain link.
 */
export function termPeekAttrs(peek: PeekAttrs): PeekAttrs & { [PEEK_PRESS_ATTRIBUTE]?: '' } {
  return peek[PEEK_ATTRIBUTE] ? { ...peek, [PEEK_PRESS_ATTRIBUTE]: '' } : peek
}

/**
 * The address of a record EMBEDDED in another: its host's address and the
 * part, `crawler-bays:<id>/npc` (a bay's crew NPC) or `systems:<id>/table`
 * (the roll table it carries). It has no dataset row of its own, so the Peek
 * resolves it through its host (`PeekPopup`).
 */
export function embeddedPeekAddress(
  schemaName: string,
  hostId: string,
  part: 'npc' | 'table'
): string {
  return `${schemaName}:${hostId}/${part}`
}

/**
 * The Peek address of the roll table a record carries (`<schema>:<id>/table`),
 * or none for a record with no dataset row to resolve it through.
 */
export function tablePeekAddress(source: unknown): string | undefined {
  if (source === null || typeof source !== 'object') return undefined
  const { schemaName, id } = source as { schemaName?: unknown; id?: unknown }
  return typeof schemaName === 'string' && typeof id === 'string'
    ? embeddedPeekAddress(schemaName, id, 'table')
    : undefined
}

/**
 * The attributes that make an element a Peek trigger, or none: a synthetic ref
 * (built from embedded data) has no dataset row to show unless its caller
 * names one (`address`, an `embeddedPeekAddress`), a pattern is drawn by its
 * own page, and inside a Peek (or a picker's list, `PeekOffContext`) nothing
 * peeks. A `down` trigger (damaged
 * or destroyed) says so, and its Peek is down the same way; one inside a
 * Compact or a Mini says its Peek is a Mini (E23).
 */
export function usePeekAttrs(
  ref: EntityRef | undefined,
  address?: string,
  down: Down = false
): PeekAttrs {
  const inside = useInsidePeek()
  const size = useContext(PeekSizeContext)
  const off = useContext(PeekOffContext)
  if (inside || off) return {}
  const at = address ?? (ref && !ref.synthetic && !ref.pattern ? peekAddress(ref) : undefined)
  if (!at) return {}
  const condition = conditionOf(down)
  return {
    [PEEK_ATTRIBUTE]: at,
    ...(condition ? { [PEEK_DOWN_ATTRIBUTE]: condition } : {}),
    ...(size === 'mini' ? { [PEEK_SIZE_ATTRIBUTE]: size } : {})
  }
}
