import { describe, expect, test } from 'bun:test'
import { todayDay } from '../../../lib/formatDate'
import type { KithSide } from '../useKithSide'
import { kithDayOf, sessionPlans } from '../useNextSession'

/** r7 C10 (MD7-09): a plan whose day has passed reads "Last session", never "Next session". */
describe('the plans a recap names', () => {
  const GULCH = { title: 'The Gulch', date: '2026-11-23' }
  const TOLL = { title: 'Toll gate', date: '2026-11-30' }

  test('before the table plays, today’s plan is next', () => {
    expect(sessionPlans([GULCH, TOLL], [], '2026-11-23', '2026-11-16')).toMatchObject({
      next: expect.stringContaining('The Gulch'),
      last: null
    })
  })

  test('once today’s session has ended, today’s plan is the last one and the next is after it', () => {
    const plans = sessionPlans([GULCH, TOLL], [], '2026-11-23', '2026-11-23')
    expect(plans.last).toContain('The Gulch')
    expect(plans.next).toContain('Toll gate')
  })

  test('a plan whose day passed is the last session', () => {
    expect(sessionPlans([GULCH], [], '2026-11-25', null)).toMatchObject({
      next: null,
      last: expect.stringContaining('The Gulch')
    })
  })

  test('a plan the room marked played is the last one, even on its own day (r8 B8)', () => {
    const plans = sessionPlans([{ ...GULCH, played: '2026-11-23' }, TOLL], [], '2026-11-23', null)
    expect(plans.last).toContain('The Gulch')
    expect(plans.next).toContain('Toll gate')
  })

  test('on Kith.town, the next plan is of the day Kith.town has', () => {
    const day = (d: string) => sessionPlans([], [d], '2026-01-01', null).next ?? ''
    const next = (kithDay: string) =>
      sessionPlans([GULCH, TOLL], [GULCH.date, TOLL.date], '2026-11-20', null, kithDay).next
    // The plan Prep gave that day; with none, no guess at which was moved.
    expect(next(TOLL.date)).toBe(`Toll gate · ${day(TOLL.date)}`)
    expect(next('2026-11-26')).toBe(day('2026-11-26'))
    // One with no day keeps its title.
    expect(sessionPlans([{ title: 'Some day' }], [], '2026-11-20', null, TOLL.date).next).toBe(
      'Some day'
    )
    // A player, who reads no plan, is told the same day.
    expect(sessionPlans([], [GULCH.date], '2026-11-20', null, '2026-11-26').next).toBe(
      day('2026-11-26')
    )
  })

  test('tonight’s plan is the next one, not the last, after a roll earlier today', () => {
    const plans = sessionPlans([TOLL], [TOLL.date], TOLL.date, TOLL.date, TOLL.date)
    expect(plans.next).toContain(TOLL.title)
    expect(plans.last).toBeNull()
  })

  test('Kith.town’s day is of the first session yet to start, not the one on now', () => {
    const at = (hours: number) => ({ startsAt: Math.floor(Date.now() / 1000) + hours * 3600 })
    const day = (hours: number) => todayDay(new Date(at(hours).startsAt * 1000))
    const kith = (next: unknown, ...upcoming: unknown[]) =>
      ({ campaignId: 'hollow', table: { next, upcoming } }) as unknown as KithSide
    expect(kithDayOf(kith(at(1), at(168)))).toBe(day(1))
    expect(kithDayOf(kith(at(-1), at(168)))).toBe(day(168))
    expect(kithDayOf(kith(at(-1)))).toBeUndefined()
    expect(kithDayOf(kith(null))).toBeUndefined()
    expect(kithDayOf(null)).toBeUndefined()
  })

  test('a plan with no day yet never stands in front of a dated one', () => {
    const later = { title: 'Some day' }
    expect(sessionPlans([{}, later, TOLL], [], '2026-11-23', null).next).toContain(TOLL.title)
    expect(sessionPlans([later], [], '2026-11-23', null).next).toBe('Some day')
  })
})
