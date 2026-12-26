import { describe, expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'
import type { RefMetaEntity } from 'salvageunion-reference'
import { SalvageUnionReference } from 'salvageunion-reference'
import { NeighbourRow } from '../NeighbourRow'

const traits = SalvageUnionReference.findAllIn('traits', () => true) as RefMetaEntity[]
const [first, second] = traits as [RefMetaEntity, RefMetaEntity]

describe('NeighbourRow', () => {
  test('the way back and the way on are quiet links, an arrow each, the word for a screen reader', () => {
    const { container } = render(
      <NeighbourRow
        neighbours={[
          { label: 'Previous', entities: [first], back: true },
          { label: 'Next', entities: [second], end: true }
        ]}
      />
    )
    expect(screen.queryByRole('heading')).toBeNull()
    const [previous, next] = screen.getAllByRole('listitem')
    expect(previous?.textContent).toBe(`Previous: ${first.name}`)
    expect(next?.textContent).toBe(`Next: ${second.name}`)
    expect(previous?.firstElementChild?.tagName.toLowerCase()).toBe('svg')
    expect(next?.lastElementChild?.tagName.toLowerCase()).toBe('svg')
    expect(container.querySelectorAll('.su-neighbours__end')).toHaveLength(1)
  })

  test('a side with several names lists them; an empty side is not drawn, and a row with none is nothing', () => {
    const { container, rerender } = render(
      <NeighbourRow
        neighbours={[
          { label: 'Previous', entities: [] },
          { label: 'Next', entities: [first, second], end: true }
        ]}
      />
    )
    expect(screen.queryByText(/Previous/)).toBeNull()
    expect(container.textContent).toContain(`${first.name}, ${second.name}`)
    rerender(<NeighbourRow neighbours={[{ label: 'Previous', entities: [] }]} />)
    expect(container.innerHTML).toBe('')
  })
})
