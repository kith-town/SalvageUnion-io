/**
 * RelatedUnits — each linked unit a contentful Mini of its kind, its name
 * opening its sheet and its vitals its body, never a relation chip; Edit puts
 * Unassign in its chip group. Read draws each empty place, with Assign and
 * + Create only for a viewer who may write the sheet.
 */

import { describe, expect, mock, test } from 'bun:test'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { LinkedUnitLink } from '../LinkedUnitLink'
import { usePrinting } from '../printing.model'
import { RelatedUnits } from '../RelatedUnits'
import { FoldEmptyRelated } from '../relatedUnitsFold.model'

describe('RelatedUnits', () => {
  test("on paper a Mech's drones print, its Pilot does not", () => {
    render(
      <RelatedUnits
        editable={false}
        companionsOnPaper
        units={[
          { key: 'p1', kind: 'pilot', name: 'Bonesaw', href: '/p1' },
          { key: 'd1', kind: 'companion', name: 'Sestra Drone', href: '/d1' }
        ]}
      />
    )
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    act(() => {
      window.dispatchEvent(new Event('beforeprint'))
    })
    expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual([
      expect.stringContaining('Sestra Drone')
    ])
    act(() => {
      window.dispatchEvent(new Event('afterprint'))
    })
  })

  test('mounted by the switch to paper itself, it is drawn for paper at once', () => {
    const slots = [
      { key: 'mech', kind: 'mech', assign: null, createHref: '/build/new/mech' }
    ] as const
    const Page = () =>
      usePrinting() ? <RelatedUnits editable={false} writes units={[]} slots={slots} /> : 'Story'
    render(<Page />)
    act(() => {
      window.dispatchEvent(new Event('beforeprint'))
    })
    expect(screen.queryByText('Story')).toBeNull()
    expect(screen.queryByText('Related units')).toBeNull()
    act(() => {
      window.dispatchEvent(new Event('afterprint'))
    })
    expect(screen.getByText('Story')).toBeTruthy()
  })

  test('on paper a place to fill is not drawn, nor a head with nothing under it', () => {
    render(
      <RelatedUnits
        editable={false}
        writes
        units={[]}
        slots={[{ key: 'mech', kind: 'mech', assign: null, createHref: '/build/new/mech' }]}
      />
    )
    expect(screen.getByText('Related units')).toBeTruthy()
    act(() => {
      window.dispatchEvent(new Event('beforeprint'))
    })
    expect(screen.queryByText('Related units')).toBeNull()
    act(() => {
      window.dispatchEvent(new Event('afterprint'))
    })
    expect(screen.getByText('Related units')).toBeTruthy()
  })

  test('a unit held in a Campaign wears its owner chip on its head', () => {
    render(
      <RelatedUnits
        editable={false}
        units={[
          { key: 'p1', kind: 'pilot', name: 'Bonesaw', href: '/p1', owner: 'Mine' },
          { key: 'p2', kind: 'pilot', name: 'Mara', href: '/p2' }
        ]}
      />
    )
    const [mine, other] = screen.getAllByRole('listitem')
    expect(mine?.querySelector('.su-entity-mini__pill')?.textContent).toContain('Mine')
    expect(other?.textContent).not.toContain('Mine')
  })

  test('Read: a grid of Minis, each linking to its sheet, its vitals under its name', () => {
    render(
      <RelatedUnits
        editable={false}
        units={[
          {
            key: 'm1',
            kind: 'mech',
            name: 'Scrapper',
            href: '/build/mechs/m1',
            readings: [{ label: 'SP', value: '9/9' }]
          },
          { key: 'p1', kind: 'pilot', name: 'Not shared' }
        ]}
      />
    )
    const list = screen.getByRole('list', { name: 'Related units' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(
      within(list)
        .getByRole('link', { name: /Scrapper/ })
        .getAttribute('href')
    ).toBe('/build/mechs/m1')
    expect(list.textContent).toContain('9/9')
    // No relation chip label ("MECH | Scrapper").
    expect(list.querySelector('.su-chip-link')).toBeNull()
  })

  test('Edit: an empty place is a placeholder Mini, what stands in for it its body', () => {
    render(
      <RelatedUnits
        editable
        units={[]}
        slots={[
          {
            key: 'crawler',
            kind: 'crawler',
            assign: <button type="button">Assign</button>,
            createHref: '/crawlers/new?game=g1',
            extra: <span>Mock Crawler Level</span>
          }
        ]}
      />
    )
    const body = document.querySelector('.su-entity-mini__body')
    expect(body?.textContent).toContain('Mock Crawler Level')
    expect(screen.getByText('No crawler')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Create/ }).getAttribute('href')).toContain(
      '/crawlers/new?game=g1'
    )
  })

  test('where it folds empty (a phone’s Mech sheet), nothing linked is one shut line naming what is missing (r6 E10)', () => {
    const slot = (kind: 'pilot' | 'crawler') => ({
      key: kind,
      kind,
      assign: <button type="button">Assign</button>,
      createHref: `/${kind}s/new`
    })
    render(
      <FoldEmptyRelated.Provider value>
        <RelatedUnits editable={false} writes units={[]} slots={[slot('pilot'), slot('crawler')]} />
      </FoldEmptyRelated.Provider>
    )
    expect(screen.getByText('No Pilot · No crawler')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: /Related units/ }).getAttribute('aria-expanded')
    ).toBe('false')
  })

  test('Read draws each empty place: plain to a reader, Assign and + Create to a writer', () => {
    const slot = {
      key: 'mech',
      kind: 'mech' as const,
      assign: <button type="button">Assign</button>,
      createHref: '/mechs/new',
      extra: <span>Mock Crawler Level</span>
    }
    const { unmount } = render(<RelatedUnits editable={false} units={[]} slots={[slot]} />)
    expect(screen.getByText('Related units')).toBeTruthy()
    expect(screen.getByText('No Mech')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Assign' })).toBeNull()
    expect(screen.queryByRole('link', { name: /Create/ })).toBeNull()
    unmount()
    render(<RelatedUnits editable={false} writes units={[]} slots={[slot]} />)
    expect(screen.getByRole('button', { name: 'Assign' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /Create/ }).getAttribute('href')).toContain(
      '/mechs/new'
    )
    // What stands in for the place (a stepper) is Edit's alone.
    expect(screen.queryByText('Mock Crawler Level')).toBeNull()
  })

  test('a companion is a Mini linking to its own page, with no ⋯', () => {
    render(
      <RelatedUnits
        editable
        units={[
          {
            key: 'companion-x',
            kind: 'companion',
            name: 'Sestra Drone',
            href: '/mechs/m1/companions/x'
          }
        ]}
      />
    )
    expect(screen.getByRole('link', { name: /Sestra Drone/ }).getAttribute('href')).toBe(
      '/mechs/m1/companions/x'
    )
    expect(screen.queryByRole('button', { name: 'Sestra Drone actions' })).toBeNull()
  })

  test("Edit: R62 Change and Unassign ride the Mini's ⋯; Unassign takes the link off", async () => {
    const onUnassign = mock(() => undefined)
    const change = mock(({ open }: { open: boolean }) => (open ? <p>Change picker open</p> : null))
    render(
      <RelatedUnits
        editable
        units={[{ key: 'p1', kind: 'pilot', name: 'Bonesaw', onUnassign, change }]}
      />
    )
    // No button of its own on the head but the ⋯ (C2b: the head stays one line).
    expect(screen.queryByRole('button', { name: /^Unassign/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Change/ })).toBeNull()
    const menuFor = async () => {
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Bonesaw actions' }))
      })
      return screen.getByRole('menu')
    }
    await act(async () => {
      fireEvent.click(within(await menuFor()).getByRole('menuitem', { name: 'Change Pilot' }))
    })
    expect(screen.getByText('Change picker open')).toBeTruthy()
    await act(async () => {
      fireEvent.click(within(await menuFor()).getByRole('menuitem', { name: 'Unassign' }))
    })
    expect(onUnassign).toHaveBeenCalledTimes(1)
  })

  test('Read: a writer still has the ⋯ and its Change; a reader has none', async () => {
    const change = mock(({ open }: { open: boolean }) => (open ? <p>Change picker open</p> : null))
    const units = [{ key: 'mech', kind: 'mech' as const, name: 'Scrapper', change }]
    const { unmount } = render(<RelatedUnits editable={false} units={units} />)
    expect(screen.queryByRole('button', { name: 'Scrapper actions' })).toBeNull()
    unmount()

    render(<RelatedUnits editable={false} writes units={units} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Scrapper actions' }))
    })
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Change Mech' })
      )
    })
    expect(screen.getByText('Change picker open')).toBeTruthy()
  })
})

describe('LinkedUnitLink', () => {
  test('a unit named outside Related units is a Mini linking to its sheet', () => {
    render(<LinkedUnitLink kind="crawler" name="Tenacity" href="/build/crawlers/c1" />)
    expect(screen.getByRole('link', { name: /Tenacity/ }).getAttribute('href')).toBe(
      '/build/crawlers/c1'
    )
  })
})
