import { describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Button } from '../../atoms/Button'
import { PopoverPanel } from '../PopoverPanel'

function Menu({ onPick }: { onPick: () => void }) {
  return (
    <PopoverPanel label="Sheet actions" trigger={<Button aria-label="More actions">⋯</Button>}>
      <Button onClick={onPick}>Delete</Button>
      <select aria-label="Move" defaultValue="shelf" onChange={onPick}>
        <option value="shelf">Shelf</option>
        <option value="game">Campaign</option>
      </select>
    </PopoverPanel>
  )
}

async function open(): Promise<HTMLElement> {
  const trigger = screen.getByRole('button', { name: 'More actions' })
  await act(async () => {
    trigger.click()
  })
  return trigger
}

describe('PopoverPanel', () => {
  test("the trigger's own button says it is expanded", async () => {
    render(<Menu onPick={() => undefined} />)
    const trigger = await open()
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy()
  })

  test('a press on a button in the panel runs it and leaves the panel open', async () => {
    let picks = 0
    render(<Menu onPick={() => picks++} />)
    const trigger = await open()
    await act(async () => {
      screen.getByRole('button', { name: 'Delete' }).click()
    })
    expect(picks).toBe(1)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
  })

  test('a dialog opening elsewhere closes the panel', async () => {
    render(<Menu onPick={() => undefined} />)
    const trigger = await open()
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'alertdialog')
    await act(async () => {
      document.body.append(dialog)
      await new Promise(done => setTimeout(done, 0))
    })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    dialog.remove()
  })

  test("a select's new value keeps the panel open, so the control can show how its move went", async () => {
    let picks = 0
    render(<Menu onPick={() => picks++} />)
    const trigger = await open()
    await act(async () => {
      fireEvent.change(screen.getByRole('combobox', { name: 'Move' }), {
        target: { value: 'game' }
      })
    })
    expect(picks).toBe(1)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
  })

  test('Escape closes a clicked-open panel wherever focus is', async () => {
    render(<Menu onPick={() => undefined} />)
    const trigger = await open()
    ;(document.activeElement as HTMLElement | null)?.blur()
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Escape' })
      await new Promise(done => setTimeout(done, 0))
    })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
  })
})
