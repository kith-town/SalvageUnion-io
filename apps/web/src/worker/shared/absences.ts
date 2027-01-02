/**
 * Who is out of a Game's session, so its Mediator may roll for them (games.md
 * §4): on Kith.town, whoever said Out there to the session being played; off
 * it, whoever the Mediator marked "Out today" (`rooms/game/absences.ts`). At
 * any other time a player's rolls are theirs, which is checked here: a page
 * only hides the button.
 */

import { pilotLabelOf } from 'game-domain/pilotLabel'
import type { AbsenceMark } from '../../rooms/game/absences'
import { RoomRefusal } from '../../rooms/refusal'
import type { CallDeps, Caller } from './gameCalls'
import { kithOf } from './kithGames'
import { act } from './unitHomes'

/** `byHand`: this Game isn't on Kith.town, so its Mediator says who is out. */
export type Absences = { out: readonly string[]; byHand: boolean }

/** For its Mediator alone. Refused while Kith.town can't be asked about a Game that is on it. */
async function absencesOf(who: Caller, gameId: string, deps: CallDeps): Promise<Absences> {
  const said = await kithOf(deps).out(who, gameId)
  if (said !== null) return { out: said, byHand: false }
  const out = await act(deps.game(gameId), who.person, 'absences.out', undefined as never)
  return { out, byHand: true }
}

export const ABSENCE_CALLS = {
  'absences.read': async (who: Caller, a: { gameId: string }, deps: CallDeps) =>
    absencesOf(who, a.gameId, deps),
  /** The Mediator's own word on a player; who is out after it. */
  'absences.mark': async (
    who: Caller,
    { gameId, ...mark }: { gameId: string } & AbsenceMark,
    deps: CallDeps
  ) => {
    const { byHand } = await absencesOf(who, gameId, deps)
    if (!byHand) throw new RoomRefusal('Players say they’re out on Kith.town')
    await act(deps.game(gameId), who.person, 'absences.mark', mark)
    return absencesOf(who, gameId, deps)
  }
}

/**
 * Whose character a Mediator's roll on another's sheet is for: the pilot, where the same
 * player holds them, else the sheet's own unit. Refused unless that player is out.
 */
export async function rolledFor(
  who: Caller,
  { gameId, unitId, pilotId }: { gameId: string; unitId: string; pilotId: string | undefined },
  deps: CallDeps
): Promise<string | null> {
  const [{ out }, units] = await Promise.all([
    absencesOf(who, gameId, deps),
    act(deps.game(gameId), who.person, 'units', undefined as never)
  ])
  const unit = units.find(one => one.id === unitId)
  if (unit === undefined || (unit.kind !== 'pilot' && unit.kind !== 'mech'))
    throw new RoomRefusal('That sheet is not in this Campaign')
  if (unit.ownerId === null || unit.ownerId === who.person || !out.includes(unit.ownerId))
    throw new RoomRefusal('You can only roll for a player who is out')
  const pilot = units.find(
    one => one.id === pilotId && one.kind === 'pilot' && one.ownerId === unit.ownerId
  )
  return pilotLabelOf(pilot?.body) ?? pilotLabelOf(unit.body)
}
