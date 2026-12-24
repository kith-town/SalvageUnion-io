/** A roll over a player's own words offers them back; over an earlier roll it says nothing. */
import { beforeEach, describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { must } from '../../../components/__tests__/must'
import { OverlayRootContext } from '../../../components/containers/dialogContext'
import { toast } from '../../../components/index'
import { BackgroundStep } from '../BackgroundStep'
import { RollTableButton } from '../RollTableButton'

function Step({ start }: { start: string }) {
  const [background, setBackground] = useState(start)
  return (
    <BackgroundStep
      background={background}
      onChange={setBackground}
      description=""
      onDescriptionChange={() => {}}
    />
  )
}

const field = () => screen.getByLabelText<HTMLTextAreaElement>('Background (optional)')
const roll = () =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Roll background' }))
  })
const offer = () => toast.getToasts().find(line => line.action !== undefined)

describe('Roll background', () => {
  beforeEach(() => toast.dismiss())

  test('over typed words, says so and Undo puts them back', async () => {
    render(<Step start="My own story." />)
    await roll()
    await waitFor(() => expect(field().value).not.toBe('My own story.'))
    expect(offer()?.title).toBe('Replaced your text.')
    await act(async () => must(offer()?.action).onClick(new MouseEvent('click') as never))
    expect(field().value).toBe('My own story.')
  })

  test('over nothing, or over its last roll, says nothing', async () => {
    render(<Step start="" />)
    await roll()
    await waitFor(() => expect(field().value).not.toBe(''))
    await roll()
    expect(offer()).toBeUndefined()
  })

  test('words typed since take the offer away', async () => {
    render(<Step start="My own story." />)
    await roll()
    await waitFor(() => expect(offer()).toBeDefined())
    fireEvent.change(field(), { target: { value: 'Another one.' } })
    expect(offer()).toBeUndefined()
  })

  test('each field rolled over keeps its own offer', async () => {
    render(
      <>
        <Step start="My own story." />
        <Other start="My other words." />
      </>
    )
    await roll()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Roll other' }))
    })
    await waitFor(() =>
      expect(toast.getToasts().filter(line => line.action !== undefined)).toHaveLength(2)
    )
  })

  test('typing in another field leaves the offer standing', async () => {
    render(
      <>
        <Step start="My own story." />
        <Other />
      </>
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Roll other' }))
    })
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Other').value).not.toBe(''))
    await roll()
    await waitFor(() => expect(offer()).toBeDefined())
    fireEvent.change(screen.getByLabelText('Other'), { target: { value: 'Mine' } })
    expect(offer()).toBeDefined()
  })

  test('in a modal dialog, the Undo stands beside the Roll and no toast is made', async () => {
    render(
      <OverlayRootContext value={document.body}>
        <Step start="My own story." />
      </OverlayRootContext>
    )
    await roll()
    const undo = await screen.findByRole('button', { name: 'Undo' })
    expect(offer()).toBeUndefined()
    fireEvent.click(undo)
    expect(field().value).toBe('My own story.')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  test('words typed while the die is in the air are offered back', async () => {
    render(<Step start="" />)
    fireEvent.click(screen.getByRole('button', { name: 'Roll background' }))
    fireEvent.change(field(), { target: { value: 'Typed at once.' } })
    await waitFor(() => expect(offer()).toBeDefined())
    await act(async () => must(offer()?.action).onClick(new MouseEvent('click') as never))
    expect(field().value).toBe('Typed at once.')
  })
})

function Other({ start = '' }: { start?: string }) {
  const [value, setValue] = useState(start)
  return (
    <>
      <input aria-label="Other" value={value} onChange={e => setValue(e.target.value)} />
      <RollTableButton
        field="background"
        onRoll={setValue}
        replaces={value}
        ariaLabel="Roll other"
      />
    </>
  )
}
