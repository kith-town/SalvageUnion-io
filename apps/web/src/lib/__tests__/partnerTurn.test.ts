import { describe, expect, test } from 'bun:test'
import { writesInFlight } from '../../replica/unsaved'
import { inPartnerTurn } from '../partnerTurn'

/** A host's companions are one list: writes to it go one after another. */
describe('inPartnerTurn', () => {
  test('a write waits for the one before it, even one that failed', async () => {
    const said: string[] = []
    let refuse = () => {}
    const first = inPartnerTurn('h1', () => {
      said.push('first out')
      return new Promise((_, reject) => {
        refuse = () => reject(new Error('refused'))
      })
    })
    const second = inPartnerTurn('h1', async () => {
      said.push('second out')
      return 2
    })
    expect(said).toEqual(['first out'])
    refuse()
    await expect(first).rejects.toThrow('refused')
    expect(await second).toBe(2)
    expect(said).toEqual(['first out', 'second out'])
  })

  test('one waiting its turn is a write on its way: signing out waits for it', async () => {
    let answer = () => {}
    // A write of its own is counted by the store that sends it.
    void inPartnerTurn('h3', () => new Promise<void>(done => (answer = done)))
    expect(writesInFlight()).toBe(false)
    const waiting = inPartnerTurn('h3', async () => {})
    expect(writesInFlight()).toBe(true)
    answer()
    await waiting
    expect(writesInFlight()).toBe(false)
  })

  test('another host does not wait', async () => {
    const stuck = inPartnerTurn('h1', () => new Promise<void>(() => {}))
    expect(stuck).toBeInstanceOf(Promise)
    expect(await inPartnerTurn('h2', async () => 'landed')).toBe('landed')
  })
})
