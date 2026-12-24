import { describe, expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'
import { EmptyState } from '../EmptyState'

describe('EmptyState variant="inline"', () => {
  test('is one unframed line', () => {
    const { container } = render(<EmptyState variant="inline" body="No Campaigns yet" />)
    const line = container.firstElementChild as HTMLElement
    expect(line.tagName).toBe('P')
    expect(line.textContent).toBe('No Campaigns yet')
    expect(line.style.borderStyle).toBe('')
  })
})

describe('EmptyState', () => {
  test('is a dashed block: what is missing, how to make one, and one act', () => {
    const { container } = render(
      <EmptyState
        headline="No Pilots yet"
        body="Choose a class."
        action={<button type="button">Create</button>}
      />
    )
    expect((container.firstElementChild as HTMLElement).style.borderStyle).toBe('dashed')
    expect(screen.getByText('No Pilots yet')).toBeTruthy()
    expect(screen.getByText('Choose a class.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create' })).toBeTruthy()
  })
})
