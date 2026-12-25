import { afterAll, afterEach, describe, expect, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

/**
 * Binding a Game's channel on the site (`../GameChannelPicker.tsx`): the
 * channels the bot says the viewer manages, by server and category, and Bind
 * asking `channelBindings.bindPicked` for the one picked.
 */

import { installServerMocks } from '../../../components/__tests__/serverMock'

const calls: { name: string; args: unknown }[] = []
let places: () => unknown = () => ({ servers: [] })
let asked = 0
const serverMocks = await installServerMocks({
  call: (name, args) => {
    if (name === 'channelBindings.places') {
      asked += 1
      return places()
    }
    calls.push({ name, args })
    return { gameId: 'g1', gameName: 'Tenacity' }
  }
})

const { GameChannelPicker } = await import('../GameChannelPicker')
const { RoomUnreachable } = await import('../../../replica/roomCalls')
const { noteRoomChange } = await import('../../../replica/roomChanges')

afterEach(() => {
  cleanup()
  calls.length = 0
  asked = 0
})

afterAll(() => serverMocks.restore())

const PLACES = {
  servers: [
    {
      guildId: 's1',
      name: 'The Wastes',
      channels: [
        { channelId: '10', name: 'rules', categoryId: null, categoryName: null },
        { channelId: '20', name: 'rolls', categoryId: 'c1', categoryName: 'Salvage' }
      ]
    }
  ]
}

async function renderPicker(answer: () => unknown) {
  places = answer
  await act(async () => {
    render(<GameChannelPicker gameId="g1" />)
  })
}

describe('picking a Campaign’s channel on its page', () => {
  test('the channels you manage, by server and category; Bind binds the one picked', async () => {
    await renderPicker(() => PLACES)
    const select = screen.getByRole('combobox', { name: 'Pick a channel' })
    expect(screen.getByRole('option', { name: 'Salvage · #rolls' })).toBeTruthy()
    expect(screen.getByRole('option', { name: '#rules' })).toBeTruthy()
    const bind = screen.getByRole('button', { name: 'Bind' }) as HTMLButtonElement
    expect(bind.disabled).toBe(true)
    await act(async () => {
      fireEvent.change(select, { target: { value: '20' } })
    })
    await act(async () => {
      fireEvent.click(bind)
    })
    expect(calls).toEqual([
      { name: 'channelBindings.bindPicked', args: { gameId: 'g1', channelId: '20' } }
    ])
  })

  test('nowhere to bind says why, and looks again on a press alone', async () => {
    await renderPicker(() => ({ servers: [] }))
    expect(
      screen.getByText(/You and the bot need to be in the same server, and both able to post\./)
    ).toBeTruthy()
    // Discord limits how often it is asked: a change in the Game does not ask again.
    await act(async () => noteRoomChange())
    expect(asked).toBe(1)
    places = () => PLACES
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Look again' }))
    })
    expect(asked).toBe(2)
    expect(screen.getByRole('combobox', { name: 'Pick a channel' })).toBeTruthy()
  })

  test('Discord not answering is said as that, and a short list as short', async () => {
    await renderPicker(() => ({ servers: [], unanswered: true }))
    expect(screen.getByText('Discord isn’t answering. Try again in a moment.')).toBeTruthy()
    places = () => ({ ...PLACES, unanswered: true })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Look again' }))
    })
    expect(screen.getByRole('combobox', { name: 'Pick a channel' })).toBeTruthy()
    expect(
      screen.getByText(/^Discord didn’t answer for every server, so some may be missing\./)
    ).toBeTruthy()
  })

  test('an answer that never comes is said, not waited on for good', async () => {
    await renderPicker(() => {
      throw new RoomUnreachable('channelBindings.places did not reach the server')
    })
    expect(screen.getByRole('button', { name: 'Look again' })).toBeTruthy()
    expect(screen.queryByRole('combobox')).toBeNull()
  })
})
