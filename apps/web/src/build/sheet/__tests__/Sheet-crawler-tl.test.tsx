/**
 * A crawler's Tech Level is the chapter band's TL chip, ahead of its TYPE
 * chip, and nowhere in the body; in Edit the chip carries its stepper, a Free
 * Edit of the stored rung. Exercises the real in-memory store, signed in.
 */

import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { installServerMocks } from '../../../components/__tests__/serverMock'

const serverMocks = await installServerMocks()

const { resetStores } = await import('../../../replica/__tests__/resetStores')
const { withSignedInBackend } = await import('../../../replica/__tests__/signedInBackend')
const { useUnits } = await import('../../../replica/units')
const { Sheet } = await import('../Sheet')

afterAll(() => {
  serverMocks.restore()
})

withSignedInBackend()

const crawlerInput = {
  schemaVersion: 1 as const,
  name: 'Iron Tortoise',
  techLevel: 2,
  systems: []
}

beforeEach(() => {
  resetStores()
})

/** The band's chips, beside the name (the sheet's one h1). */
function bandOf(): HTMLElement {
  const band = screen.getByRole('heading', { level: 1 }).closest('.su-chapter-band__row')
  if (!(band instanceof HTMLElement)) throw new Error('no chapter band')
  return band
}

describe('Crawler sheet — TL in the head', () => {
  test('Read: the band carries TL, the identity body does not', async () => {
    const crawler = await useUnits.getState().create('crawler', crawlerInput)
    await act(async () => {
      render(<Sheet kind="crawler" id={crawler.id} readOnly />)
    })

    // Read is the sheet dashboard: TL is the masthead's figure, read-only.
    const tl = screen.getByText('TL', { selector: '.su-strip__label' })
    expect(tl.closest('.su-strip__cell')?.textContent).toContain('2')
    expect(screen.queryByRole('button', { name: /tech level/i })).toBeNull()
  })

  test('Edit: the TL chip steps the stored rung', async () => {
    const crawler = await useUnits.getState().create('crawler', crawlerInput)
    await act(async () => {
      render(<Sheet kind="crawler" id={crawler.id} />)
    })

    expect(within(screen.getByLabelText('Crawler identity')).queryByText('TL')).toBeNull()
    await act(async () => {
      fireEvent.click(within(bandOf()).getByRole('button', { name: 'Increase Tech Level' }))
    })
    await waitFor(() => expect(useUnits.getState().get('crawler', crawler.id)?.techLevel).toBe(3))
  })
})
