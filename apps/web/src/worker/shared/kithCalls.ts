/** The calls of a Game run on Kith (ADR-070), as `./gameCalls.ts` answers them. */
import type { SafetyChange } from 'kithtown/kith/core'
import type { CallDeps, Caller } from './gameCalls'
import type { KithIntent } from './kith'
import { answerKith, kithTable } from './kith'
import { safetyOnKith } from './kithSafety'
import { kithStart } from './kithStart'

export const KITH_CALLS = {
  'kith.start': async (who: Caller, a: { link?: true }, deps: CallDeps) => kithStart(deps, who, a),
  'kith.table': async (who: Caller, a: { gameId: string }, deps: CallDeps) =>
    kithTable(deps, who, a),
  'kith.answer': async (
    who: Caller,
    a: { gameId: string; sessionId: string; intent: KithIntent },
    deps: CallDeps
  ) => answerKith(deps, who, a),
  'kith.safety': async (
    who: Caller,
    a: { gameId: string; change?: SafetyChange | null },
    deps: CallDeps
  ) => safetyOnKith(deps, who, a)
}
