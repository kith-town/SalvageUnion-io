/**
 * Processing Inert Meld Nanites in Downtime (False Flag p.66), from Play: the
 * player's step box (`PlayDowntimeStep`) and the Mediator's Downtime list
 * both process them here, in the Craft step, as Upkeep is paid in its own.
 *
 * Every Inert pile rolls a d20 and is spent; a 20 is an Active Meld Nanite
 * (`processNanites`). It needs an Intact Nanite Processing Bay. The spent
 * piles go as this Downtime's one Nanites op (`claim`), as Upkeep does, so
 * two presses or two tabs cannot spend the same piles twice, and a claim that
 * did not land is sent again with the same dice (`keptRoll`). The dice go
 * on the roll log (`recordPlayRoll`, play.md §8) and the words come back only
 * once the op has landed.
 */

import type { Crawler } from 'game-domain/schemas/crawler'
import { keptRoll, letDiceGo } from '../lib/keptDice'
import { diceInTheAir } from '../lib/rollSuspense'
import { exoticBucket, naniteProcessingGate, processNanites } from '../lib/rules/exoticSalvage'
import { scrapTurn, writeInTurn } from '../lib/writeInTurn'
import { playCopy } from '../messages/play'
import type { PlayStore } from './play.model'
import { recordPlayRoll } from './playRolls.model'
import type { Settling } from './playUpkeep.model'
import type { PlayDowntime } from './situation.model'

/** What the crawler's bay can do this Downtime, and how many piles wait. */
export function naniteStatus(crawler: Crawler | null) {
  const gate = crawler
    ? naniteProcessingGate(crawler)
    : { present: false, damaged: false, operational: false }
  const inert = crawler ? exoticBucket(crawler.scrapPool ?? {}, 'inertNanites') : 0
  return { ...gate, inert }
}

/**
 * The dice for the Inert piles in the air, where there are any: before anything
 * they are processed with is read, so what the crew changes meanwhile stands.
 */
export async function naniteDiceInTheAir(
  crawler: Crawler | null,
  store: Pick<PlayStore, 'get'>
): Promise<void> {
  if (crawler === null) return
  const { operational, inert } = naniteStatus(store.get('crawler', crawler.id) ?? crawler)
  if (operational && inert > 0) await diceInTheAir()
}

/** Process every Inert pile: what happened, and whether there is nothing left to try again. */
export async function processDowntimeNanites({
  crawler,
  store,
  rollD20,
  label,
  runId,
  claim
}: {
  crawler: Crawler | null
  store: Pick<PlayStore, 'get'>
  rollD20: () => number
  /** What the roll log calls it: the step it was processed in. */
  label: string
  /** This Downtime: dice kept through a refusal never reach the next. */
  runId: string
  claim: PlayDowntime['claim']
}): Promise<Settling> {
  if (crawler === null) return { said: null, settled: true }
  await naniteDiceInTheAir(crawler, store)
  return writeInTurn(scrapTurn(crawler.id), async () => {
    const fresh = store.get('crawler', crawler.id) ?? crawler
    if (!naniteProcessingGate(fresh).operational) return { said: null, settled: true }
    const kept = `nanites:${runId}:${crawler.id}`
    const roll = await keptRoll(kept, async () => rollD20)
    const result = processNanites(fresh.scrapPool ?? {}, () => roll(20))
    if (result.processed === 0) return { said: playCopy('noInertNanites'), settled: true }
    const answer = await claim('nanites', crawler.id, { scrapPool: result.pool })
    if (answer === 'already' || answer === 'made') letDiceGo(kept)
    if (answer === 'already') return { said: playCopy('nanitesAlreadyProcessed'), settled: true }
    if (answer !== 'made') return { said: null, settled: false }
    const said = playCopy('processedNanites', { processed: result.processed, found: result.found })
    recordPlayRoll({
      tableName: playCopy('processNanites'),
      rolls: result.rolls,
      label,
      outcome: said
    })
    return { said, settled: true }
  })
}
