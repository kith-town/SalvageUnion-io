/**
 * The Downtime checklist: the Crawler Downtime guide's steps (Workshop Manual
 * p.227), and whose each one is. The crew does some of them once, together;
 * the rest are each Pilot's own. A list to tick off and nothing more: no step
 * changes a sheet, and none waits on another.
 *
 * Pure. Kept here, by the guide's own ids, so a room needs no reference data to
 * check one; the test holds it to the guide.
 */

export type DowntimeStep = { id: string; name: string; whose: 'crew' | 'pilot' }

/** In the guide's order. */
export const DOWNTIME_STEPS: readonly DowntimeStep[] = [
  { id: 'b8ef9784-3967-4f7d-8e8c-b8d487788a39', name: 'Tally Salvage', whose: 'crew' },
  { id: 'a1c2d3e4-f5a6-4b7c-8d9e-0f1a2b3c4d5e', name: 'Upkeep & Upgrade', whose: 'crew' },
  { id: 'b2d3e4f5-a6b7-4c8d-9e0f-1a2b3c4d5e6f', name: 'Restore your Mech & Pilot', whose: 'pilot' },
  { id: '68160ae7-7225-4fd1-8d20-78f8f2dceb2f', name: 'Trade', whose: 'crew' },
  {
    id: '771abe00-8ee5-411c-9b06-11da332adf9b',
    name: 'Craft Mech Chassis, Systems, and Modules',
    whose: 'pilot'
  },
  { id: 'fa5c132e-7104-4cb7-ac2b-ed265369dc0f', name: 'Customise your Mech', whose: 'pilot' },
  { id: '63ad0f0b-9df8-4df6-9091-2319c00690d4', name: 'Train your Pilot', whose: 'pilot' },
  { id: '99498470-f82d-48bd-9733-41852eda04a1', name: 'Obtain Pilot Equipment', whose: 'pilot' },
  { id: '43b78ab6-d7d5-4fb4-8e73-da40d63cd9af', name: 'Gather Cantina Rumours', whose: 'pilot' },
  {
    id: 'baae7a69-43ee-4217-94b9-1e046e4fa744',
    name: 'Prepare for the next Salvage Run',
    whose: 'crew'
  }
]

export const CREW_STEPS = DOWNTIME_STEPS.filter(step => step.whose === 'crew')
export const PILOT_STEPS = DOWNTIME_STEPS.filter(step => step.whose === 'pilot')

/** A Downtime under way: the ids of the steps ticked, the crew's and each Pilot's by their id. */
export type DowntimeRun = {
  startedAt: number
  crew: string[]
  pilots: Record<string, string[]>
}

/** What is ticked in the crew's list (`pilotId` null) or a Pilot's. */
export const ticked = (run: DowntimeRun, pilotId: string | null): readonly string[] =>
  pilotId === null ? run.crew : (run.pilots[pilotId] ?? [])

/** The steps of that list not ticked yet, in the guide's order. */
export const stepsLeft = (run: DowntimeRun, pilotId: string | null): DowntimeStep[] => {
  const done = ticked(run, pilotId)
  return (pilotId === null ? CREW_STEPS : PILOT_STEPS).filter(step => !done.includes(step.id))
}

/** The run with one step ticked or cleared. */
export function withTick(
  run: DowntimeRun,
  pilotId: string | null,
  step: string,
  done: boolean
): DowntimeRun {
  const others = ticked(run, pilotId).filter(id => id !== step)
  const next = done ? [...others, step] : others
  return pilotId === null
    ? { ...run, crew: next }
    : { ...run, pilots: { ...run.pilots, [pilotId]: next } }
}
