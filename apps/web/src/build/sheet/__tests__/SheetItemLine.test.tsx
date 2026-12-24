/**
 * SheetItemLine — an item's controls in its Mini's chip group (C8, hard
 * rules C8 and R11): the condition is the `ConditionMenu`, Uses the
 * horizontal `Stat` in edit mode, then the actions and the one ✕, each in
 * the Mini's `[data-chip-group]`, whose name is then the link.
 */
import { describe, expect, mock, test } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'
import { chooseCondition } from '../../../components/__tests__/chooseCondition'
import type { EntityFormModel } from '../../../components/index'
import { Entity } from '../../../components/index'
import { SheetItemLine } from '../SheetItemLine'

const MODEL: EntityFormModel = {
  ref: { schemaName: 'systems', id: 'x', slug: 'token', name: 'Mini', synthetic: true },
  title: 'Mini',
  kind: { stamp: 'System', type: 'System', domain: 'gear', nature: 'have' },
  tone: 'ink',
  facts: [],
  traits: [],
  art: { kind: 'none' }
}

const TOKEN = <Entity size="mini" context="loadout" model={MODEL} mode={{ kind: 'read' }} />

/** The chip group a control sits in. */
const groupOf = (el: Element) => el.closest('[data-chip-group]')

describe('SheetItemLine — Edit', () => {
  test('the condition is a menu that sets any of the three in one pick', async () => {
    const onConditionSet = mock(() => undefined)
    render(
      <SheetItemLine
        token={TOKEN}
        name="Data Scanner"
        condition="intact"
        readOnly={false}
        onConditionSet={onConditionSet}
      />
    )
    const badge = screen.getByRole('button', {
      name: 'Data Scanner status: Intact'
    })
    expect(badge.closest('.su-sheet-item__condition')).toBeTruthy()
    expect(groupOf(badge)).toBeTruthy()
    await chooseCondition(badge, 'Destroyed')
    expect(onConditionSet).toHaveBeenCalledWith('destroyed')
  })

  test('Uses is a label-first Stat with its steps, clamped to 0 and the max', () => {
    const onChange = mock((_next: number) => undefined)
    const { container } = render(
      <SheetItemLine
        token={TOKEN}
        name="First Aid Kit"
        readOnly={false}
        uses={{ remaining: 3, max: 3, onChange }}
      />
    )
    const cell = container.querySelector('.su-sheet-item__uses')
    expect(cell?.classList.contains('su-stat-cell')).toBe(true)
    expect(cell?.textContent).toBe('Uses3/3')
    const add = screen.getByRole('button', {
      name: 'Increase First Aid Kit uses'
    })
    expect(add.getAttribute('aria-disabled')).toBe('true')
    expect(groupOf(add)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Decrease First Aid Kit uses' }))
    expect(onChange).toHaveBeenCalledWith(2)
    expect(screen.getByRole('status').textContent).toBe('First Aid Kit uses: 3')
  })

  test('an item with no uses draws no Uses', () => {
    const { container } = render(
      <SheetItemLine
        token={TOKEN}
        name="Data Scanner"
        readOnly={false}
        uses={{ remaining: 0, max: 0, onChange: () => undefined }}
      />
    )
    expect(container.querySelector('.su-sheet-item__uses')).toBeNull()
  })
})

describe('SheetItemLine — Read', () => {
  test('intact, the Mini alone', () => {
    const { container } = render(
      <SheetItemLine token={TOKEN} name="Data Scanner" condition="intact" readOnly />
    )
    expect(container.textContent?.startsWith('Mini')).toBe(true)
    expect(container.textContent).not.toContain('Intact')
  })

  test('damaged, the StatusBadge reads it, with nothing to press', () => {
    render(<SheetItemLine token={TOKEN} name="Data Scanner" condition="damaged" readOnly />)
    expect(screen.getByText('Damaged')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
