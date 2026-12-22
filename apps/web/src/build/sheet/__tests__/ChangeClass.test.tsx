/**
 * Change Class writes the picked class in one patch once confirmed; Cancel
 * writes nothing.
 */

import { describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { pilotFixture } from '../../../components/__tests__/fixtures'
import { resolveClassName } from '../../../lib/classRef'
import { ChangeClass } from '../ChangeClass'

const PILOT = pilotFixture({
  id: 'p1',
  name: 'Yara Voss',
  callsign: 'Ghost',
  classRef: 'hauler'
})

describe('ChangeClass', () => {
  test('Change Class writes the picked class once confirmed, and Cancel writes nothing', async () => {
    const patches: Record<string, unknown>[] = []
    render(<ChangeClass pilot={PILOT} patch={p => patches.push(p as never)} />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Change Class' }))
    })
    let dialog = await screen.findByRole('dialog')
    // The picker's body is a chunk of its own: the dialog can be up before it.
    const cancel = await within(dialog).findByRole('button', { name: 'Cancel' })
    await act(async () => {
      fireEvent.click(cancel)
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(patches).toEqual([])

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Change Class' }))
    })
    dialog = await screen.findByRole('dialog')
    const confirm = () =>
      within(dialog).getAllByRole('button', { name: 'Change Class' }).at(-1) as HTMLButtonElement
    // The current class is no change: nothing to confirm yet.
    expect(confirm().disabled).toBe(true)
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('radio', { name: /Scout/ }))
    })
    expect(confirm().disabled).toBe(false)
    await act(async () => {
      fireEvent.click(confirm())
    })
    expect(patches).toHaveLength(1)
    expect(resolveClassName(String(patches[0]?.classRef))).toBe('Scout')
  })
})
