import { describe, expect, test } from 'bun:test'
import { InteractionType } from 'discord-api-types/v10'
import { discordRest } from 'kithtown/bot/rest'
import { makeExecuteInteraction } from '../adapter'

type Context = Parameters<typeof makeExecuteInteraction>[0]

/** A command's follow-up on a Discord that answers with `statuses` in turn (0 drops the connection), and how often it was asked. */
async function followUp(statuses: readonly number[]) {
  let asked = 0
  const fetch = (async () => {
    const status = statuses[asked] ?? 500
    asked += 1
    if (status === 0) throw new TypeError('connection reset')
    return Response.json({}, { status })
  }) as unknown as typeof globalThis.fetch
  const interaction = makeExecuteInteraction({
    raw: { type: InteractionType.ApplicationCommand, token: 'tok', member: { user: { id: 'u' } } },
    applicationId: 'app',
    rest: discordRest('bot-token', { retries: 3, fetch }),
    sink: {}
  } as unknown as Context)
  const refused = await interaction.followUp({ content: 'A card' }).then(
    () => null,
    (error: unknown) => error
  )
  return { asked, refused }
}

describe('a follow-up', () => {
  test('is posted once more after a server error or a dropped connection, so the answer is not lost', async () => {
    expect(await followUp([502, 200])).toEqual({ asked: 2, refused: null })
    expect(await followUp([0, 200])).toEqual({ asked: 2, refused: null })
  })

  test('is not posted again after a refusal, or a second server error', async () => {
    expect(await followUp([400, 200])).toMatchObject({ asked: 1, refused: { status: 400 } })
    expect(await followUp([502, 502, 200])).toMatchObject({ asked: 2, refused: { status: 502 } })
  })
})
