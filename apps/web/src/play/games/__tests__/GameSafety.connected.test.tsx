import { afterAll, describe, expect, test } from 'bun:test'
import { render, waitFor } from '@testing-library/react'
import type { SafetySend } from 'kithtown/kith/ui/react/safety'
import { installServerMocks } from '../../../components/__tests__/serverMock'

/** What a Campaign's Safety tab says when Kith.town's tools can't be had (`../GameSafety.tsx`). */

let answer: () => unknown = () => null
const serverMocks = await installServerMocks({ call: () => answer() })
const { GameSafety } = await import('../GameSafety')
const { playSafetyCopy } = await import('../../../messages/play-safety')
const { RoomDeclined } = await import('../../../replica/roomSocket')

afterAll(() => serverMocks.restore())

/** The `send` the tab gave the kit's element. */
async function sendOf(): Promise<SafetySend> {
  const { container } = render(<GameSafety gameId="g1" mediator={false} />)
  const element = container.querySelector('st-safety') as { send?: SafetySend } | null
  await waitFor(() => expect(element?.send).toBeFunction())
  return element?.send as SafetySend
}

const said = (asked: Promise<unknown>) => asked.then(String, (error: Error) => error.message)

describe('a Safety tab whose call fails', () => {
  test('a refusal keeps its own words; a defect never shows its text', async () => {
    const send = await sendOf()
    answer = () => {
      throw new RoomDeclined('Ask your Mediator.')
    }
    expect(await said(send(null))).toBe('Ask your Mediator.')
    answer = () => {
      throw new Error('kith.safety answered 500')
    }
    expect(await said(send(null))).toBe(playSafetyCopy('toolsUnread'))
    const line = { act: 'add', kind: 'line', body: 'Spiders' } as const
    expect(await said(send(line))).toBe(playSafetyCopy('toolsUnsaved'))
  })
})
