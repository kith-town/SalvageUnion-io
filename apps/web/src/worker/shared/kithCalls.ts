/** The calls of a Game run on Kith (ADR-070), as `./gameCalls.ts` answers them. */
import type { SafetyChange } from 'kithtown/kith/core'
import type { CallDeps, Caller } from './gameCalls'
import type { KithIntent } from './kith'
import { answerKith, hideKith, kithCharacter, kithTable, linkKith } from './kith'
import { safetyOnKith } from './kithSafety'
import { kithStart } from './kithStart'

/** What Kith's calls reach of a call's deps. */
const kithDeps = (deps: CallDeps) => ({
  db: deps.db,
  game: (gameId: string) => deps.game(gameId) as never,
  kith: deps.kith,
  bot: deps.bot,
  waitUntil: deps.waitUntil
})

export const KITH_CALLS = {
  'kith.start': async (who: Caller, a: { link?: true }, deps: CallDeps) => kithStart(deps, who, a),
  'kith.table': async (who: Caller, a: { gameId: string }, deps: CallDeps) =>
    kithTable(kithDeps(deps), who, a),
  'kith.character': async (who: Caller, a: { gameId: string }, deps: CallDeps) =>
    kithCharacter(kithDeps(deps), who, a),
  'kith.link': async (who: Caller, a: { gameId: string; link: string | null }, deps: CallDeps) =>
    linkKith(kithDeps(deps), who, a),
  'kith.hide': async (who: Caller, a: { gameId: string; hidden: boolean }, deps: CallDeps) =>
    hideKith(kithDeps(deps), who, a),
  'kith.answer': async (
    who: Caller,
    a: { gameId: string; sessionId: string; intent: KithIntent },
    deps: CallDeps
  ) => answerKith(kithDeps(deps), who, a),
  'kith.safety': async (
    who: Caller,
    a: { gameId: string; change?: SafetyChange | null },
    deps: CallDeps
  ) => safetyOnKith(kithDeps(deps), who, a)
}
