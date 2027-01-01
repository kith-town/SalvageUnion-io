import { describe, expect, it } from 'bun:test'
import guides from 'salvageunion-reference/data/guides.json'
import type { DowntimeRun } from '../downtimeList'
import { CREW_STEPS, DOWNTIME_STEPS, PILOT_STEPS, stepsLeft, withTick } from '../downtimeList'

const RUN: DowntimeRun = { startedAt: 1, crew: [], pilots: {} }
const [first] = PILOT_STEPS
if (first === undefined) throw new Error('no steps')

describe('the Downtime checklist', () => {
  it('is the guide’s steps, in its order', () => {
    const guide = guides.find(each => each.guideType === 'downtime')
    expect(DOWNTIME_STEPS.map(({ id, name }) => ({ id, name }))).toEqual(
      (guide?.steps ?? []).map(({ id, name }) => ({ id, name }))
    )
  })

  it('ticks a step once for one Pilot, and clears it', () => {
    const once = withTick(withTick(RUN, 'p1', first.id, true), 'p1', first.id, true)
    expect(once.pilots).toEqual({ p1: [first.id] })
    expect(stepsLeft(once, 'p1')).toHaveLength(PILOT_STEPS.length - 1)
    expect(stepsLeft(once, 'p2')).toEqual(PILOT_STEPS)
    expect(stepsLeft(once, null)).toEqual(CREW_STEPS)
    expect(stepsLeft(withTick(once, 'p1', first.id, false), 'p1')).toEqual(PILOT_STEPS)
  })
})
