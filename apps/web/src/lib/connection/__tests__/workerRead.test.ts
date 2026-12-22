import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { RoomDeclined } from '../../../replica/roomSocket'
import { workerWrite } from '../workerRead'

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
