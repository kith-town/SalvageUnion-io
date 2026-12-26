import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { RoomDeclined } from '../../../replica/roomSocket'
import { holdWorkerRead, refreshWorkerReads, workerWrite } from '../workerRead'

/** What a write to a Worker route throws, by what the route answered. */

const fetched = spyOn(globalThis, 'fetch')
const answers = (status: number, body: unknown) =>
  fetched.mockImplementation((async () => Response.json(body, { status })) as never)

afterEach(() => {
  fetched.mockRestore()
})

describe('workerWrite', () => {
  test('a refusal is the player’s to read, saving paused among them; a server error is not', async () => {
    for (const status of [400, 503]) {
      answers(status, { refusal: 'Not now' })
      const refused = workerWrite('/x')
      await expect(refused).rejects.toBeInstanceOf(RoomDeclined)
      await expect(refused).rejects.toThrow('Not now')
    }
    answers(500, { refusal: 'stack' })
    await expect(workerWrite('/x')).rejects.toThrow('answered 500')
  })
})

test('a refresh while an older read is out asks again after it, once for all who want one', async () => {
  const out: ((answer: Response) => void)[] = []
  const spy = spyOn(globalThis, 'fetch').mockImplementation(
    (() => new Promise<Response>(resolve => out.push(resolve))) as never
  )
  holdWorkerRead('/queue', 'old')
  const refreshes = [1, 2, 3].map(() => refreshWorkerReads('/queue'))
  expect(out).toHaveLength(1)
  out[0]?.(Response.json({ value: 'before the second write' }))
  await refreshes[0]
  await Bun.sleep(0)
  expect(out).toHaveLength(2)
  out[1]?.(Response.json({ value: 'after it' }))
  await Promise.all(refreshes)
  expect(out).toHaveLength(2)
  spy.mockRestore()
})
