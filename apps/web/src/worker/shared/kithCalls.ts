/** The calls of a Game run on Kith (ADR-070), as `./gameCalls.ts` answers them: the kit's, whole. */
import type { HearBy, SafetyChange } from 'kithtown/kith/core'
import type { KithIntent } from 'kithtown/kith/worker'
import type { CallDeps, Caller } from './gameCalls'
import { kithOf } from './kithGames'

export const KITH_CALLS = {
  /** Whether they may start a Campaign, and what they could link it to; `link`, their press of the dialog's button. */
  'kith.start': async (who: Caller, a: { link?: true }, deps: CallDeps) =>
    kithOf(deps).look(who, { link: a.link === true }),
  /** The Kith table the Game is linked to, as the viewer sees it there. */
  'kith.table': async (who: Caller, a: { gameId: string }, deps: CallDeps) =>
    kithOf(deps).side(who, a.gameId),
  /** Its Mediator puts a Campaign from before Kith.town on it; its side again, or `signIn` where they have to sign in there first. */
  'kith.link': async (who: Caller, a: { gameId: string }, deps: CallDeps) =>
    kithOf(deps).bring(who, a.gameId),
  /** How they hear about sessions, once `by` is saved; null where the Campaign isn’t on Kith.town. */
  'kith.hearing': async (
    who: Caller,
    a: { gameId: string; by?: HearBy; timezone?: string },
    deps: CallDeps
  ) => kithOf(deps).hearing(who, a.gameId, a.by, a.timezone),
  /** In, maybe or out for the Kith table's next session; the table again. */
  'kith.answer': async (
    who: Caller,
    a: { gameId: string; sessionId: string; intent: KithIntent },
    deps: CallDeps
  ) => kithOf(deps).answer(who, a.gameId, a.sessionId, a.intent),
  /** The Safety tab, once `change` is made. Nobody, the Mediator included, is told who added a line. */
  'kith.safety': async (
    who: Caller,
    a: { gameId: string; change?: SafetyChange | null },
    deps: CallDeps
  ) => kithOf(deps).safety(who, a.gameId, a.change)
}
