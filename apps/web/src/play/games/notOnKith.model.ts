import type { KithSide } from './useKithSide'

/** Never linked, or taken off by its Mediator; a Kith.town that is away or won't answer is neither. */
export const notOnKith = (side: KithSide): boolean =>
  side.table === null && (side.why === 'setup' || side.off === true)
