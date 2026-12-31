/**
 * `/su roll` handler tests — execute + autocomplete against mock interactions.
 *
 * su.test.ts already pins the builder shape; these exercise the handler
 * logic: the known-table happy path, the unknown-table ephemeral error, and
 * the autocomplete substring filter + Discord's 25-choice cap.
 */
import { describe, expect, test } from 'bun:test'
import { MessageFlags } from 'discord-api-types/v10'
import type { LogRollArgs } from 'game-domain/botWire'
import { handleButtonInteraction } from '../buttons'
import { buildRollMessage, buildSeeTableMessage, rollCommand } from '../commands/roll'
import { setSiteClient } from '../commands/siteReply'
import type { ContainerData } from '../container'
import { createSiteClient } from '../play/client'
import { cardText } from './cardText'
import { fakeAutocomplete, fakeExecute } from './fakeInteraction'

/** Shared narrow-interaction fakes; see fakeInteraction.ts. */
function mockChatInput(table: string | null) {
  const { interaction, replies } = fakeExecute({
    subcommand: 'roll',
    strings: { table }
  })
  return { interaction, replies }
}

function mockAutocomplete(focused: string) {
  const { interaction, responses } = fakeAutocomplete({ subcommand: 'roll', focused })
  return { interaction, responses }
}

describe('rollCommand.execute', () => {
  test('a named table replies with a V2 container, publicly', async () => {
    const { interaction, replies } = mockChatInput('Core Mechanic')
    await rollCommand.execute(interaction)
    expect(replies).toHaveLength(1)
    const reply = replies[0]
    if (!reply) throw new Error('expected a reply')
    // V2 is all-in per message: components and the flag, never embeds.
    expect(reply.components).toHaveLength(1)
    expect(reply.embeds).toBeUndefined()
    // Ephemeral is absent; the flag carries IsComponentsV2 alone.
    expect(reply.flags).toBe(MessageFlags.IsComponentsV2)
  })

  test('defaults to Core Mechanic when no table is given', async () => {
    const { interaction, replies } = mockChatInput(null)
    await rollCommand.execute(interaction)
    expect(replies).toHaveLength(1)
    const reply = replies[0]
    if (!reply) throw new Error('expected a reply')
    expect(reply.components).toHaveLength(1)
    expect(reply.content).toBeUndefined()
  })

  test('table lookup is case-insensitive', async () => {
    const { interaction, replies } = mockChatInput('core mechanic')
    await rollCommand.execute(interaction)
    expect(replies[0]?.components).toHaveLength(1)
  })

  test('an unknown table replies with an ephemeral container, not a dead-end string', async () => {
    const { interaction, replies } = mockChatInput('Not A Real Table')
    await rollCommand.execute(interaction)
    expect(replies).toHaveLength(1)
    const reply = replies[0]
    if (!reply) throw new Error('expected a reply')
    expect(reply.content).toBeUndefined()
    expect(reply.components).toHaveLength(1)
    // Ephemeral AND V2 — a typo is the asker's problem, not the channel's.
    expect(reply.flags).toBe(MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral)
  })

  test('a near-miss offers tapped recovery rather than telling you to try again', async () => {
    const { interaction, replies } = mockChatInput('criticl damage')
    await rollCommand.execute(interaction)
    const container = replies[0]?.components?.[0] as { components: unknown[] }
    const row = container.components.find(c => (c as { type: number }).type === 1) as
      | { components: { label: string }[] }
      | undefined
    expect(row).toBeDefined()
    // The search index that already backs autocomplete finds the real table.
    expect(row?.components.map(b => b.label)).toContain('Critical Damage')
  })
})

describe('rollCommand.autocomplete', () => {
  test('filters table names by the focused substring (case-insensitive)', async () => {
    const { interaction, responses } = mockAutocomplete('core')
    await rollCommand.autocomplete(interaction)
    expect(responses).toHaveLength(1)
    const choices = responses[0]
    if (!choices) throw new Error('expected a response')
    expect(choices.length).toBeGreaterThan(0)
    // Every choice must actually contain the query, and name === value.
    for (const c of choices) {
      expect(c.name.toLowerCase()).toContain('core')
      expect(c.value).toBe(c.name)
    }
    expect(choices.some(c => c.name === 'Core Mechanic')).toBe(true)
  })

  test('an empty focused value returns every table, capped at 25', async () => {
    const { interaction, responses } = mockAutocomplete('')
    await rollCommand.autocomplete(interaction)
    expect(responses[0]?.length).toBeLessThanOrEqual(25)
    expect(responses[0]?.length).toBeGreaterThan(0)
  })

  test('a no-match query responds with an empty choice list', async () => {
    const { interaction, responses } = mockAutocomplete('zzzqqqxyzzy123')
    await rollCommand.autocomplete(interaction)
    expect(responses[0]).toEqual([])
  })
})

describe('the roll result buttons', () => {
  const buttonsOf = (data: ContainerData) =>
    data.blocks.flatMap(block => (block.kind === 'buttons' ? block.buttons : []))

  test('one row: Roll again, then See table, which carries the result', () => {
    const message = buildRollMessage('Reactor Overload', 'Alex', () => 14)
    if ('error' in message) throw new Error(message.error)
    const buttons = buttonsOf(message.data)
    expect(buttons.map(button => button.label)).toEqual(['↻ Roll again', 'See table'])
    const see = buttons[1]
    expect(see?.kind === 'action' ? see.customId : '').toBe('su:table:Reactor Overload|14')
  })

  test('a private roll puts Post to channel between them', () => {
    const message = buildRollMessage('Reactor Overload', 'Alex', () => 14, true)
    if ('error' in message) throw new Error(message.error)
    expect(buttonsOf(message.data).map(button => button.label)).toEqual([
      '↻ Roll again',
      'Post to channel',
      'See table'
    ])
  })
})

describe('buildSeeTableMessage', () => {
  test('answers privately with the whole table, the rolled row marked', () => {
    const message = buildSeeTableMessage('Reactor Overload|14', 'Alex')
    if ('error' in message) throw new Error(message.error)
    expect(message.flags).toBe(MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral)
    const body = cardText(message.data)
    expect(body).toContain('-# ROLL THE DIE:')
    expect(body).toContain('> **▶** `11–19` **Reactor Overheat**')
    expect(body).toContain('> -# ROLLED 14 · Alex')
    expect(body).toContain('`1` **Reactor Overload**')
  })

  test('an unreadable payload is an error, not a throw', () => {
    expect(buildSeeTableMessage('nonsense')).toEqual({
      error: 'That button is no longer readable.'
    })
  })
})

describe('a public roll is offered to its Campaign’s Feed (logRoll)', () => {
  const logged: unknown[] = []
  const watch = () =>
    setSiteClient({
      ...createSiteClient(undefined),
      logRoll: args => {
        logged.push(args)
        return Promise.resolve({ kind: 'ok', value: { ok: true, logged: true } })
      }
    })

  test('a public roll names its channel, table, die and outcome', async () => {
    logged.length = 0
    const restore = watch()
    const { interaction } = fakeExecute({
      strings: { table: 'Core Mechanic' },
      userId: 'd-rosa',
      channelId: 'c-1'
    })
    await rollCommand.execute(interaction)
    restore()
    expect(logged).toHaveLength(1)
    expect(logged[0]).toMatchObject({
      discordId: 'd-rosa',
      channelId: 'c-1',
      tableName: 'Core Mechanic'
    })
    const sent = logged[0] as { rolls: number[]; outcome: string }
    expect(sent.rolls).toHaveLength(1)
    expect(sent.outcome.length).toBeGreaterThan(0)
  })

  test('a private roll is never offered', async () => {
    logged.length = 0
    const restore = watch()
    const { interaction } = fakeExecute({
      strings: { table: 'Core Mechanic' },
      booleans: { private: true },
      channelId: 'c-1'
    })
    await rollCommand.execute(interaction)
    restore()
    expect(logged).toHaveLength(0)
  })

  test('where it could be two of theirs, only they are asked, and a button answers', async () => {
    const asked: LogRollArgs[] = []
    const id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
    const restore = setSiteClient({
      ...createSiteClient(undefined),
      logRoll: args => {
        asked.push(args)
        const pick = [
          { gameId: id, name: 'Rust Coast', mediator: false },
          { gameId: 'g-2', name: 'Tenacity', mediator: true }
        ]
        const value =
          args.game === undefined
            ? { ok: true as const, logged: false, pick }
            : { ok: true as const, logged: true }
        return Promise.resolve({ kind: 'ok', value })
      }
    })
    const { interaction, followUps } = fakeExecute({
      strings: { table: 'Core Mechanic' },
      channelId: 'c-1'
    })
    await rollCommand.execute(interaction)
    expect(followUps).toHaveLength(1)
    expect(followUps[0]?.flags).toBe(MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral)
    const customId = JSON.stringify(followUps[0]).match(/su:log:[^"]+/)?.[0] ?? ''
    const said: unknown[] = []
    const hear = async (payload: unknown) => void said.push(payload)
    await handleButtonInteraction({
      customId,
      values: [],
      user: { id: 'd-rosa' },
      channelId: 'c-1',
      reply: hear,
      deferReply: async () => {},
      update: hear,
      editReply: hear,
      followUp: hear
    })
    restore()
    const [first, second] = asked
    expect(second).toMatchObject({ game: id, tableName: 'Core Mechanic', outcome: first?.outcome })
    expect(second?.rolls).toEqual(first?.rolls as number[])
    // The buttons go first, so a second press can't log it again.
    expect(said).toHaveLength(2)
    expect(JSON.stringify(said)).not.toContain('su:log')
    expect(JSON.stringify(said[1])).toContain('The roll is on the Feed.')
  })

  test('offers every Campaign it could be, past one row of buttons', async () => {
    const pick = Array.from({ length: 7 }, (_, n) => ({
      gameId: `g-${n}`,
      name: `Campaign ${n}`,
      mediator: false
    }))
    const restore = setSiteClient({
      ...createSiteClient(undefined),
      logRoll: async () => ({ kind: 'ok', value: { ok: true, logged: false, pick } })
    })
    const { interaction, followUps } = fakeExecute({ strings: { table: 'Core Mechanic' } })
    await rollCommand.execute(interaction)
    restore()
    expect(JSON.stringify(followUps[0]).match(/su:log:/g)).toHaveLength(7)
  })

  test('a question Discord refuses leaves the roll as it stands', async () => {
    const pick = [{ gameId: 'g-1', name: 'Rust Coast', mediator: false }]
    const restore = setSiteClient({
      ...createSiteClient(undefined),
      logRoll: async () => ({ kind: 'ok', value: { ok: true, logged: false, pick } })
    })
    const { interaction, replies } = fakeExecute({ strings: { table: 'Core Mechanic' } })
    interaction.followUp = () => Promise.reject(new Error('429'))
    await rollCommand.execute(interaction)
    restore()
    expect(replies).toHaveLength(1)
  })
})
