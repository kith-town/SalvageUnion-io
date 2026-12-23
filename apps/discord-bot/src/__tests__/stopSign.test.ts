import { afterEach, describe, expect, test } from 'bun:test'
import type { LiftStopArgs, ShowStopArgs } from 'game-domain/botWire'
import { setSiteClient } from '../commands/siteReply'
import { suCommand } from '../commands/su'
import type { SiteClient } from '../play/client'
import { createSiteClient } from '../play/client'
import type { LiftStopResult, ShowStopResult, SiteResult } from '../play/types'
import type { ReplyArg } from './fakeInteraction'
import { fakeAutocomplete, fakeExecute } from './fakeInteraction'
import { buttonInteractionHandlerFor } from './helpers'

/**
 * `/su stop-sign`. Who may show it and lift it is the site's call
 * (`apps/web/src/worker/__tests__/botGateway.test.ts`); these pin what the bot
 * asks, that only whoever asked sees the answer, and that it never says the
 * sign is up when it may not be.
 */

let restore: (() => void) | null = null
afterEach(() => {
  restore?.()
  restore = null
})

const GAMES = [
  { gameId: 'g-1', name: 'Reclamation', mediator: true },
  { gameId: 'g-2', name: 'Rust Coast', mediator: false }
]
const UP: ShowStopResult = {
  stop: 'up',
  game: { gameId: 'g-2', name: 'Rust Coast', mediator: false },
  shownAt: 1_766_496_000_000,
  mayLift: true
}

function siteSays(
  shown: SiteResult<ShowStopResult>,
  lifted: SiteResult<LiftStopResult> = { kind: 'ok', value: { stop: 'down' } }
) {
  const asked: (ShowStopArgs | LiftStopArgs)[] = []
  const client: SiteClient = {
    ...createSiteClient(undefined),
    gamesForAutocomplete: async () => ({ kind: 'ok', value: { games: GAMES } }),
    showStop: async args => {
      asked.push(args)
      return shown
    },
    liftStop: async args => {
      asked.push(args)
      return lifted
    }
  }
  restore = setSiteClient(client)
  return asked
}

const text = (sent: ReplyArg[]) => JSON.stringify(sent)
const customIds = (sent: ReplyArg[]) =>
  [...text(sent).matchAll(/"custom_id":"([^"]+)"/g)].map(([, id]) => id ?? '')
const isPrivate = (sent: ReplyArg[]) => sent.every(({ flags }) => (Number(flags) & 64) !== 0)

const ask = async (options: Parameters<typeof fakeExecute>[0] = {}) => {
  const fake = fakeExecute({ subcommand: 'stop-sign', userId: 'd-me', ...options })
  await suCommand.execute(fake.interaction)
  expect(fake.deferred).toEqual({ called: true, ephemeral: true })
  expect(isPrivate(fake.followUps)).toBe(true)
  return fake
}

describe('/su stop-sign', () => {
  test('shows it for the channel, or a thread’s channel, and offers to resume', async () => {
    const asked = siteSays({ kind: 'ok', value: UP })
    const { followUps } = await ask({ channelId: 'thread', categoryId: 'c-2', inThread: true })
    expect(asked).toEqual([{ discordId: 'd-me', channelIds: ['thread', 'c-2'], inThread: true }])
    expect(text(followUps)).toContain('The Stop Sign is up for Rust Coast')
    expect(text(followUps)).toContain('Only your Mediator is told it was you')

    const [resume = ''] = customIds(followUps)
    const pressed = buttonInteractionHandlerFor(resume, 'd-me')
    await pressed.handle()
    expect(asked[1]).toEqual({
      discordId: 'd-me',
      gameId: 'g-2',
      shownAt: 1_766_496_000_000
    })
    expect(isPrivate(pressed.followUps)).toBe(true)
    expect(text(pressed.followUps)).toContain('The Stop Sign is down')
  })

  test('leaves resuming to the Mediator where it isn’t theirs alone', async () => {
    siteSays({ kind: 'ok', value: { ...UP, mayLift: false } })
    const { followUps } = await ask()
    expect(customIds(followUps)).toEqual([])
    expect(text(followUps)).toContain('Your Mediator resumes play')
  })

  test('asks which Campaign, and shows it in the one picked', async () => {
    const asked = siteSays({ kind: 'ok', value: { stop: 'pick', games: GAMES } })
    const { followUps } = await ask()
    expect(text(followUps)).toContain('isn’t up yet')
    const ids = customIds(followUps)
    expect(ids).toEqual(['su:stop:g-1', 'su:stop:g-2'])
    await buttonInteractionHandlerFor(ids[1] ?? '', 'd-me').handle()
    expect(asked[1]).toEqual({ discordId: 'd-me', channelIds: [], game: 'g-2' })
  })

  test('sends the Campaign named, and offers every one they are in', async () => {
    const asked = siteSays({ kind: 'ok', value: UP })
    await ask({ strings: { game: 'g-2' } })
    expect(asked[0]).toMatchObject({ game: 'g-2' })
    const { interaction, responses } = fakeAutocomplete({ subcommand: 'stop-sign', focused: 'r' })
    await suCommand.autocomplete(interaction)
    expect(responses[0]?.map(({ value }) => value)).toEqual(['g-1', 'g-2'])
  })

  test('always says when it isn’t up, and to tell the table instead', async () => {
    siteSays({ kind: 'denied', reason: 'unlinked', message: 'No account.' })
    const stranger = text((await ask()).edits)
    expect(stranger).toContain('isn’t up')
    expect(stranger).toContain('tell the table yourself')
    expect(stranger).toContain('/stop-sign')
    restore?.()
    restore = setSiteClient(createSiteClient(undefined))
    const down = text((await ask()).edits)
    expect(down).toContain('may not be up')
    expect(down).toContain('tell the table yourself')
  })

  test('says so when a pause is over, or isn’t theirs to lift', async () => {
    siteSays({ kind: 'ok', value: UP }, { kind: 'ok', value: { stop: 'over' } })
    const over = buttonInteractionHandlerFor('su:lift:g-2|1')
    await over.handle()
    expect(text(over.followUps)).toContain('already over')
    restore?.()
    siteSays(
      { kind: 'ok', value: UP },
      { kind: 'denied', reason: 'forbidden', message: 'Only the Mediator can lift it' }
    )
    const refused = buttonInteractionHandlerFor('su:lift:g-2|1')
    await refused.handle()
    expect(text(refused.edits)).toContain('Only the Mediator can lift it')
  })
})
