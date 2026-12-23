import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { diceInTheAir, holdRollsFor } from '../rollSuspense'

const WAIT = 40

/** Whether `roll` has landed, once everything already settled has run. */
async function landed(roll: Promise<void>): Promise<boolean> {
  let done = false
  void roll.then(() => {
    done = true
  })
  await new Promise(resolve => setTimeout(resolve))
  return done
}

const plates = () => document.querySelectorAll('st-rolling').length

describe('the moment the dice are in the air', () => {
  let button: HTMLButtonElement

  beforeEach(async () => {
    // Loaded, so the wait is the wait alone.
    await import('kithtown/ui/rolling')
    holdRollsFor(WAIT)
    button = document.createElement('button')
    document.body.append(button)
  })
  afterEach(() => {
    holdRollsFor(0)
    button.remove()
  })

  test('a press holds its roll up, with the dice on show until they land', async () => {
    button.click()
    const roll = diceInTheAir()
    expect(await landed(roll)).toBe(false)
    expect(plates()).toBe(1)
    await roll
    expect(plates()).toBe(0)
  })

  test('the next roll of the same press waits no more; the next press does', async () => {
    button.click()
    await diceInTheAir()
    expect(await landed(diceInTheAir())).toBe(true)
    button.click()
    const again = diceInTheAir()
    expect(await landed(again)).toBe(false)
    await again
  })

  test('rolls made together land together', async () => {
    button.click()
    const rolls = [diceInTheAir(), diceInTheAir()]
    expect(await landed(rolls[1] ?? Promise.resolve())).toBe(false)
    expect(plates()).toBe(1)
    await Promise.all(rolls)
  })

  test('the page takes no other press until they land, but the Stop Sign’s', async () => {
    let pressed = 0
    const other = document.createElement('button')
    other.addEventListener('click', () => {
      pressed += 1
    })
    document.body.append(other)
    const sign = document.createElement('st-stop-sign')
    const stop = document.createElement('button')
    let stopped = false
    stop.addEventListener('click', () => {
      stopped = true
    })
    sign.append(stop)
    document.body.append(sign)
    button.click()
    const roll = diceInTheAir()
    other.click()
    stop.click()
    expect(stopped).toBe(true)
    await roll
    expect(pressed).toBe(0)
    other.click()
    expect(pressed).toBe(1)
    other.remove()
    sign.remove()
  })
})
