import type { KithSide } from './useKithSide'

/** Never linked, let go there, or taken off by its Mediator; a Kith.town that is away or won't answer is none of them. */
export const notOnKith = (side: KithSide): boolean => side.campaignId === null
