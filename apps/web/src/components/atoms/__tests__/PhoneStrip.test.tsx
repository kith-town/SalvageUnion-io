import { describe, expect, mock, test } from 'bun:test'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { PhoneStrip } from '../PhoneStrip'
import { StripPhone } from '../stripSlot'
import type { PhoneVital } from '../vitalControl'

const vital = (given: Partial<PhoneVital> = {}): PhoneVital => ({
  key: 'hp',
  label: 'HP',
  name: 'Hit Points',
  value: 4,
  max: 10,
  ...given
})

function strip(vitals: PhoneVital[], shows: 'marks' | 'counters' = 'marks') {
  return render(
    <StripPhone.Provider value={shows}>
      <PhoneStrip
        label="Vitals"
        vitals={vitals}
        cells={<div>Marks</div>}
        actions={<div>Actions</div>}
      />
    </StripPhone.Provider>
  )
}

describe('PhoneStrip', () => {
  test('each live number is one labelled counter with its steps', () => {
    const onChange = mock((_next: number) => {})
    strip([vital({ onChange }), vital({ key: 'ap', label: 'AP', name: 'Ability Points' })])
    const counters = within(screen.getByRole('group', { name: 'Vitals' }))
    expect(counters.getAllByRole('group')).toHaveLength(2)
    fireEvent.click(counters.getByRole('button', { name: 'Decrease Hit Points' }), { detail: 1 })
    expect(onChange).toHaveBeenCalledWith(3)
    // One the viewer may not write has nothing to press.
    expect(counters.queryByRole('button', { name: 'Decrease Ability Points' })).toBeNull()
  })

  test('at its floor a step stays in the tab order and does nothing', () => {
    const onChange = mock((_next: number) => {})
    strip([vital({ value: 0, onChange })])
    const down = screen.getByRole<HTMLButtonElement>('button', { name: 'Decrease Hit Points' })
    expect(down.disabled).toBe(false)
    expect(down.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(down, { detail: 1 })
    expect(onChange).not.toHaveBeenCalled()
  })

  test('off the first page only the counters stay', () => {
    strip([vital()], 'counters')
    expect(screen.getByRole('group', { name: 'Vitals' })).toBeTruthy()
    expect(screen.queryByText('Marks')).toBeNull()
    expect(screen.queryByText('Actions')).toBeNull()
  })
})
