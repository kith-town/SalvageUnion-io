import { describe, expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'
import type { ChangelogWeek } from 'kithtown/astro/changelog'
import { Changelog } from '../Changelog'

const week = (monday: string, items: ChangelogWeek['items']): ChangelogWeek => ({
  week: monday,
  added: [],
  fixed: [],
  items
})
const added = (text: string) => ({ kind: 'new' as const, text })

describe('Changelog', () => {
  test('renders an empty state when there are no entries', () => {
    render(<Changelog weeks={[]} />)
    expect(screen.getByText('Nothing new yet.')).toBeTruthy()
  })

  test('a week is headed by its Monday, what is new before what is fixed, no pull request named', () => {
    const { container } = render(
      <Changelog
        weeks={[
          week('2026-07-20', [
            { kind: 'fixed', text: 'Fixed a typo', pr: 519 },
            { kind: 'new', text: 'Added a chassis', pr: 518 }
          ])
        ]}
      />
    )
    const headline = screen.getByRole('heading', { level: 2 })
    expect(headline.querySelector('time')?.getAttribute('dateTime')).toBe('2026-07-20')
    expect(headline.textContent).toBe('Week of 20 July')
    expect(Array.from(container.querySelectorAll('h3'), h => h.textContent)).toEqual([
      'New',
      'Fixed'
    ])
    expect(Array.from(container.querySelectorAll('li li'), li => li.textContent)).toEqual([
      'Added a chassis',
      'Fixed a typo'
    ])
    expect(container.textContent).not.toContain('518')
    // The feed links a week by its Monday.
    expect(container.querySelector('li[id="2026-07-20"]')).not.toBeNull()
  })

  test('each week is a TitledBox article, the week on the tab; one kind alone heads itself', () => {
    const { container } = render(
      <Changelog weeks={[week('2026-07-20', [added('Added a chassis')])]} />
    )
    const head = container.querySelector('st-box[role="article"].su-box .su-entity-compact__head')
    expect(head?.getAttribute('style')).toContain('--su-strip')
    expect(head?.querySelector('.su-entity-compact__notch h2 time')).not.toBeNull()
    expect(Array.from(container.querySelectorAll('h3'), h => h.textContent)).toEqual(['New'])
  })

  test('the last four weeks stand open, the older ones fold, another year named', () => {
    const mondays = ['2027-01-18', '2027-01-11', '2027-01-04', '2026-12-28', '2026-12-21']
    const { container } = render(<Changelog weeks={mondays.map(m => week(m, [added(m)]))} />)
    const older = container.querySelector('details')
    expect(older?.querySelector('summary')?.textContent).toBe('Older changes')
    expect(Array.from(older?.querySelectorAll('h2') ?? [], h => h.textContent)).toEqual([
      'Week of 21 December 2026'
    ])
    expect(container.querySelectorAll('h2')).toHaveLength(5)
  })
})
