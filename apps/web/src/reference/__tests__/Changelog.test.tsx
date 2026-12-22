import { describe, expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'
import type { ChangelogEntry } from '../Changelog'
import { Changelog } from '../Changelog'

describe('Changelog', () => {
  test('renders an empty state when there are no entries', () => {
    render(<Changelog entries={[]} />)
    expect(screen.getByText('Nothing new yet.')).toBeTruthy()
  })

  test('renders the date as the headline and bullet items', () => {
    const entries: ChangelogEntry[] = [
      {
        date: '2026-07-20',
        items: [
          { kind: 'new', text: 'Added a chassis' },
          { kind: 'fixed', text: 'Fixed a typo' }
        ]
      }
    ]
    render(<Changelog entries={entries} />)
    const headline = screen.getByRole('heading', { level: 2 })
    expect(headline.querySelector('time')?.getAttribute('dateTime')).toBe('2026-07-20')
    expect(headline.textContent).toBe('20 July 2026')
    expect(screen.getByText('Added a chassis')).toBeTruthy()
    expect(screen.getByText('Fixed a typo')).toBeTruthy()
  })

  test('each entry is a TitledBox article, the date on the tab', () => {
    const entries: ChangelogEntry[] = [
      { date: '2026-07-20', items: [{ kind: 'new', text: 'Added a chassis' }] }
    ]
    const { container } = render(<Changelog entries={entries} />)
    const head = container.querySelector('st-box[role="article"].su-box .su-entity-compact__head')
    expect(head?.getAttribute('style')).toContain('--su-strip')
    expect(head?.hasAttribute('data-notch')).toBe(true)
    expect(head?.querySelector('.su-entity-compact__notch h2 time')).not.toBeNull()
  })

  test('an item ends on its pull request’s link', () => {
    const entries: ChangelogEntry[] = [
      {
        date: '2026-07-23',
        items: [
          {
            kind: 'new',
            text: 'Chassis patterns get their own pages',
            pr: { label: '#518', href: 'https://example.com/pull/518' }
          }
        ]
      }
    ]
    render(<Changelog entries={entries} />)
    const link = screen.getByRole('link', { name: '#518' })
    expect(link.getAttribute('href')).toBe('https://example.com/pull/518')
    expect(screen.getByText('Chassis patterns get their own pages')).toBeTruthy()
  })

  test('a day of more than four items sorts them under New and Fixed; a shorter one does not', () => {
    const items = (['new', 'fixed', 'new', 'fixed', 'fixed'] as const).map((kind, n) => ({
      kind,
      text: `Change ${n}`
    }))
    const { container, rerender } = render(<Changelog entries={[{ date: '2026-07-23', items }]} />)
    const heads = () => Array.from(container.querySelectorAll('h3'), h => h.textContent)
    expect(heads()).toEqual(['New', 'Fixed'])
    rerender(<Changelog entries={[{ date: '2026-07-23', items: items.slice(0, 4) }]} />)
    expect(heads()).toEqual([])
  })
})
