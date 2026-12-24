/**
 * How a sent proposal reads, on the Game page's "Proposals you sent". A proposal stores no
 * before (ADR-030 §4, as amended), so a row names only the value it asks for.
 */

import { fieldLabel, proposalValueText } from 'game-domain/games/proposals'
import type { SentProposal } from '../../rooms/game/proposals'

export type { SentProposal }

/** "Judge · HP → 4 · "Ejection burn"". */
export function proposalLine(p: SentProposal): string {
  const value = proposalValueText(p.after)
  return [
    p.targetName ?? 'A sheet',
    `${fieldLabel(p.field)} → ${value}`,
    p.reason === null ? null : `“${p.reason}”`,
    p.mine || p.actorName === null ? null : `from ${p.actorName}`
  ]
    .filter(part => part !== null)
    .join(' · ')
}
