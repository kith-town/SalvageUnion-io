import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { mechFixture, pilotFixture } from '../../../components/__tests__/fixtures'
import { toast } from '../../../components/index'
import { resetStores } from '../../../replica/__tests__/resetStores'
import { withSignedInBackend } from '../../../replica/__tests__/signedInBackend'
import { useUnits } from '../../../replica/units'
import { offerNewMechToPilot } from '../offerNewMech.model'

// Giving the mech is a write: these run signed in.
withSignedInBackend()

type Offer = { action: { label: string; onClick: () => void } }

describe('offerNewMechToPilot', () => {
  beforeEach(resetStores)
  afterEach(() => {
    toast.dismiss()
    resetStores()
  })

  const pairs = () =>
    useUnits
      .getState()
      .softLinks.filter(l => l.type === 'mech-to-pilot')
      .map(l => [l.from.id, l.to.id])
  const settle = async (done: () => boolean) => {
    for (let i = 0; i < 200 && !done(); i++) await new Promise(r => setTimeout(r, 5))
  }

  test('says the new mech has no pilot, and gives it to yours in one press', async () => {
    const store = useUnits.getState()
    const pilot = pilotFixture({ id: 'bonesaw', name: 'Bonesaw', gameId: 'g1' })
    await store.adopt('pilot', pilot)
    await store.adopt('mech', mechFixture({ id: 'lizzie', name: 'Tin Lizzie', gameId: 'g1' }))
    const message = spyOn(toast, 'message')
    const success = spyOn(toast, 'success')

    offerNewMechToPilot({ id: 'lizzie', name: 'Tin Lizzie' }, pilot)
    // Nothing is assigned unasked.
    expect(pairs()).toEqual([])
    expect(message.mock.calls[0]?.[0]).toBe('Tin Lizzie is in the Campaign with no Pilot.')
    const offer = message.mock.calls[0]?.[1] as unknown as Offer
    expect(offer.action.label).toBe('Give to Bonesaw')

    offer.action.onClick()
    await settle(() => success.mock.calls.length > 0)
    expect(pairs()).toEqual([['lizzie', 'bonesaw']])
    expect(success.mock.calls[0]?.[0]).toBe('Assigned Tin Lizzie to Bonesaw.')
    message.mockRestore()
    success.mockRestore()
  })

  test('a refusal is said, and nothing is assigned', async () => {
    // The mech is in another container: the store refuses the link.
    const store = useUnits.getState()
    const pilot = pilotFixture({ id: 'bonesaw', name: 'Bonesaw', gameId: 'g1' })
    await store.adopt('pilot', pilot)
    await store.adopt('mech', mechFixture({ id: 'queen', name: 'Hangar Queen', gameId: null }))
    const message = spyOn(toast, 'message')
    const error = spyOn(toast, 'error')

    offerNewMechToPilot({ id: 'queen', name: 'Hangar Queen' }, pilot)
    const offer = message.mock.calls[0]?.[1] as unknown as Offer
    offer.action.onClick()
    await settle(() => error.mock.calls.length > 0)
    expect(error.mock.calls).toHaveLength(1)
    expect(pairs()).toEqual([])
    message.mockRestore()
    error.mockRestore()
  })
})
