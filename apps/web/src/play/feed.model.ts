/** How a session's log words the table's lines to whoever reads them, pure. */

import { playCopy } from '../messages/play'
import type { TableEvent } from '../rooms/game/events'

/**
 * A line about the reader's own act (MD2-12, r3 A6, r8 A4): the table names
 * whoever sent an alert or a proposal, ran the session or Downtime, answered
 * a proposal or joined; the one who did it reads "You", as their rolls do,
 * in every such line.
 */
const OWN: ReadonlySet<TableEvent['kind']> = new Set([
  'alert',
  'withdrawn',
  'proposal',
  'session',
  'downtime',
  'join',
  'stop'
])

/**
 * What follows the subject of a line the room words "<who> <did>"
 * (`rooms/game/events.ts`): the reader's own starts "You".
 */
const DID = [
  ` ${playCopy('saidStartedSession')}`,
  ` ${playCopy('saidEndedSession')}`,
  ` ${playCopy('saidBeganDowntime')}`,
  ` ${playCopy('saidEndedDowntime')}`,
  ` ${playCopy('saidMovedDowntime')}`,
  ' accepted: ',
  ' declined: ',
  ' undid: ',
  ` ${playCopy('saidJoined')}`,
  ` ${playCopy('saidLiftedStop')}`
] as const

/** "Mara proposes Bonesaw HP → 5", or a line from before names were said, "Mediator proposes …". */
const PROPOSES = / proposes (.+)$/

function asMine(e: TableEvent): string {
  const { text } = e
  const proposed = e.kind === 'proposal' ? PROPOSES.exec(text) : null
  if (proposed !== null) return playCopy('youPropose', { what: proposed[1] ?? '' })
  // "Mara · Rad storm rolls in": the sender's own reads "You · …".
  const at = text.indexOf(' · ')
  if (e.kind === 'alert' && at > 0) return `${playCopy('feedYou')}${text.slice(at)}`
  for (const did of DID) {
    const at = text.indexOf(did)
    if (at > 0) return `${playCopy('feedYou')}${text.slice(at)}`
  }
  const mediator = `${playCopy('feedMediator')} `
  return text.startsWith(mediator) ? `${playCopy('feedYou')} ${text.slice(mediator.length)}` : text
}

/**
 * A seat's act the room words "<unit> <does>" (`rooms/game/events.ts`), as
 * its player reads it (r7 A5): "You use Red Laser", as their rolls say "You".
 */
const SEAT_ACTS: readonly [RegExp, (what: string) => string][] = [
  [/^.+? boards (.+)$/, mech => playCopy('youBoard', { mech })],
  [/^.+? climbs out, on foot$/, () => playCopy('youClimbOut')],
  [/^.+? ejects$/, () => playCopy('youEject')],
  [/^.+? uses (.+)$/, what => playCopy('youUse', { what })],
  [/^.+? switches (.+)$/, what => playCopy('youSwitch', { what })],
  [/^.+? ended their turn$/, () => playCopy('youEndedTurn')],
  // The Mediator's own "Mara gave Razor the turn" (r8 A4).
  [/^.+? gave (.+) the turn$/, who => playCopy('youGaveTurn', { who })],
  [/^.+? moved their Scrap$/, () => playCopy('youMovedScrap')],
  [/^.+? · (.+: not applied)$/, what => `${playCopy('feedYou')} · ${what}`]
]

/** The seat acts a player's own line is reworded in. */
const SEAT_KINDS: ReadonlySet<TableEvent['kind']> = new Set(['board', 'action', 'turn', 'downtime'])

function asMyAct(text: string): string {
  for (const [said, mine] of SEAT_ACTS) {
    const found = said.exec(text)
    if (found !== null) return mine(found[1] ?? '')
  }
  return text
}

/**
 * One of the table's events as `viewerId` reads its line, wherever it is
 * listed ("Last session"): their own act says "You", and the hand
 * over that names them says "You now mediate this Game".
 */
export function tableLine(e: TableEvent, viewerId: string | null): string {
  if (viewerId === null) return e.text
  if (e.kind === 'role' && e.about === viewerId) return playCopy('youNowMediateLine')
  if (e.kind === 'leave' && e.about === viewerId) return playCopy('youWereRemovedLine')
  if (e.kind === 'roll') {
    const signed = `${playCopy('feedMediator')} · `
    return e.actorId === viewerId && e.text.startsWith(signed)
      ? `${playCopy('feedYou')} · ${e.text.slice(signed.length)}`
      : e.text
  }
  if (e.actorId !== viewerId) return e.text
  if (OWN.has(e.kind)) return asMine(e)
  return SEAT_KINDS.has(e.kind) ? asMyAct(e.text) : e.text
}
