/**
 * A Downtime step's op id (ADR-063 §6): one per Downtime, pilot and step, so
 * applying a step twice (a reload, Undo, the Mediator's Back, a second tab)
 * is a no-op. A Downtime is named by its run (`runId`), so the next one
 * applies its steps afresh.
 */

const PREFIX = 'downtime:'

export function downtimeStepOpId(run: string, pilotId: string, stepIndex: number): string {
  return `${PREFIX}${run}:${pilotId}:${stepIndex}`
}

/**
 * Restore's healing run again for a pilot who took the step before their
 * crawler had a Med Bay (r5 A12): its own op, once per run, pilot and step.
 */
export function downtimeHealOpId(run: string, pilotId: string, stepIndex: number): string {
  return `${downtimeStepOpId(run, pilotId, stepIndex)}:heal`
}

/**
 * Tally Salvage's move of a pilot's carried Scrap to the crawler (r6 D1): the
 * crawler's op, once per run and pilot; the pilot's and mech's halves carry
 * this id with `:pilot` and `:mech`.
 */
export function downtimeScrapOpId(run: string, pilotId: string): string {
  return `${PREFIX}${run}:${pilotId}:scrap`
}

/**
 * What a Downtime does once to its crawler: pay the Upkeep, or roll the
 * Deterioration for not paying it (`deterioration-bay` where the roll leaves a
 * Bay to pick, `owed-bay` once it is picked); process the Nanites; and make
 * the Research Engineer's one craft above the crawler's Tech Level.
 */
export const DOWNTIME_CLAIMS = [
  'upkeep',
  'deterioration',
  'deterioration-bay',
  'owed-bay',
  'nanites',
  'research'
] as const
export type DowntimeClaim = (typeof DOWNTIME_CLAIMS)[number]

/** The crawler op that makes a run's claim, once per Downtime. */
export function downtimeClaimOpId(run: string, claim: DowntimeClaim): string {
  return `${PREFIX}${run}:${claim}`
}

/** A step op is kept even when it changes nothing: Skip and Mark done still take the step. */
export function isDowntimeStepOp(opId: string): boolean {
  return opId.startsWith(PREFIX)
}
