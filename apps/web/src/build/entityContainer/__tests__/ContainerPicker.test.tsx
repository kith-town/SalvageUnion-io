/**
 * ContainerPicker draws one set of containers as a select, a menu or a list:
 * the shelf leads, the Games follow, actions act and pick nothing.
 */
import { describe, expect, test } from 'bun:test'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { ContainerChoice } from '../ContainerPicker'
import { ContainerPicker } from '../ContainerPicker'

const CHOICES: ContainerChoice[] = [
  { container: { kind: 'shelf' }, label: 'Builder' },
  { container: { kind: 'game', gameId: 'g1' }, label: 'Union Crawler #430', hint: 'Mediator' }
]

describe('ContainerPicker', () => {
  test('select: the shelf, then the Campaigns under "Campaigns"', () => {
    const picks: ContainerChoice[] = []
    render(
      <ContainerPicker
        variant="select"
        id="where"
        label="Where"
        value={{ kind: 'shelf' }}
        choices={CHOICES}
        onPick={c => picks.push(c)}
      />
    )
    const select = screen.getByLabelText('Where') as HTMLSelectElement
    expect([...select.options].map(o => o.textContent)).toEqual([
      'Builder',
      'Union Crawler #430 · Mediator'
    ])
    expect(select.querySelector('optgroup')?.getAttribute('label')).toBe('Campaigns')
    fireEvent.change(select, { target: { value: 'game:g1' } })
    expect(picks.map(c => c.container)).toEqual([{ kind: 'game', gameId: 'g1' }])
  })

  test('list: a Compact per choice, its hint a chip; loading pends, and with none it says why', () => {
    const picks: ContainerChoice[] = []
    const props = {
      variant: 'list',
      label: 'Where to',
      onPick: (c: ContainerChoice) => picks.push(c),
      loading: 'your Campaigns',
      empty: 'You are in no Campaign.'
    } as const
    const { rerender } = render(<ContainerPicker {...props} choices={undefined} />)
    expect(screen.getByRole('status').textContent).toContain('your Campaigns')
    rerender(<ContainerPicker {...props} choices={[]} />)
    expect(screen.getByText('You are in no Campaign.')).toBeTruthy()
    rerender(<ContainerPicker {...props} choices={CHOICES} />)
    const list = screen.getByRole('list', { name: 'Where to' })
    // A Game is a Compact (ruleset §1.9), the whole Compact the pick, its role a chip.
    const game = within(list).getByRole('button', { name: 'Union Crawler #430' })
    expect(within(list).getByText('Mediator')).toBeTruthy()
    expect(within(list).getByRole('button', { name: 'Builder' })).toBeTruthy()
    fireEvent.click(game)
    expect(picks.map(c => c.container)).toEqual([{ kind: 'game', gameId: 'g1' }])
  })
})
