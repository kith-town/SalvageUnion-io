/**
 * SB-07, PT-22: signed out, Build's sub-nav links changed the address and
 * nothing else, because the front door held none of the ids they name.
 */

import { describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { areaAnchors } from '../../../components/unionBar/areaNav.model'
import { EMPTY_PILOT_FORM_STATE } from '../../../lib/wizard/pilotFormState'
import { draftStorage, wizardDraftKey } from '../../../lib/wizard/wizardDraft'
import { BuildFrontDoor } from '../FrontDoor'

describe('Build’s front door', () => {
  test('holds the target of every in-page link in Build’s sub-nav', () => {
    const { container } = render(<BuildFrontDoor />)
    const anchors = areaAnchors('build')
    expect(anchors.length).toBeGreaterThan(0)
    for (const id of anchors) expect(container.querySelector(`[id="${id}"]`)).not.toBeNull()
  })

  test('a discarded draft leaves its door too, not only its line', async () => {
    draftStorage().setItem(wizardDraftKey('pilot'), JSON.stringify(EMPTY_PILOT_FORM_STATE))
    render(<BuildFrontDoor />)
    expect(screen.getAllByText(/Continue/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /^Discard:/ }))
    const ask = await screen.findByRole('alertdialog')
    await act(async () => {
      fireEvent.click(within(ask).getByRole('button', { name: 'Discard' }))
    })
    expect(screen.queryByText(/Continue/)).toBeNull()
  })
})
