import { describe, expect, test } from 'bun:test'
import type { CallDeps, Caller } from '../gameCalls'
import { gameCall } from '../gameCalls'
import { signedIn } from './d1'
import { world as gameWorld, ORG } from './gameWorld'
import { GM, linked, RAE, who } from './kithed'

/**
 * How many times a call waits on the database or a room, one after another: from Sydney each is a
 * fifth of a second, so this is what a press costs there. Those asked at once count as one.
 */
function far(deps: CallDeps) {
  let trips = 0
  let going: Promise<void> | undefined
  const trip = () => {
    going ??= new Promise(resolve => {
      setTimeout(() => {
        trips++
        going = undefined
        resolve()
      }, 3)
    })
    return going
  }
  /** `target`, every call on it a trip but the ones that only build a statement. */
  const away = <T extends object>(target: T): T =>
    new Proxy(target, {
      get(on, name) {
        const value: unknown = Reflect.get(on, name)
        if (typeof value !== 'function') return value
        if (name === 'prepare' || name === 'bind')
          return (...args: unknown[]) => away(value.apply(on, args) as object)
        return async (...args: unknown[]) => {
          await trip()
          return value.apply(on, args)
        }
      }
    })
  const after: Promise<unknown>[] = []
  const there: CallDeps = {
    ...deps,
    db: away(deps.db),
    game: id => away(deps.game(id)),
    account: person => away(deps.account(person)),
    waitUntil: work => void after.push(work)
  }
  return async (as: Caller, name: string, args: object) => {
    trips = 0
    const answer = await gameCall(
      name,
      args,
      trip().then(() => as),
      there
    )
    const made = trips
    await Promise.all(after.splice(0))
    return { answer, trips: made }
  }
}

describe('a call from far away', () => {
  test('joining a Campaign on Kith.town, however many play in it', async () => {
    const crew = Array.from({ length: 6 }, (_, n) => who(`p${n}`, `40000000000000000${n}`))
    const w = await linked()
    for (const { accountId, discordId } of crew)
      signedIn(w.db, { accountId, discordId, name: accountId })
    await w.send({
      players: crew.map(({ discordId }) => ({
        person: `p${discordId}`,
        discordId,
        name: 'A player',
        avatarUrl: null
      }))
    })
    const code = w.kith.state.copy?.invite ?? ''
    const { answer, trips } = await far(w.deps)(RAE, 'invites.redeem', { code })
    expect(answer).toEqual({ ok: true, value: { kind: 'joined', gameId: w.gameId } })
    expect((await w.here(w.gameId))?.players).toContain(RAE.person)
    expect(trips).toBeLessThanOrEqual(15)
  })

  test('joining by a Campaign’s own code', async () => {
    const w = gameWorld()
    signedIn(w.db, { ...RAE, name: 'Rae' })
    const gameId = (await w.call('games.create', { name: 'Marlowe' }, ORG)) as string
    const code = (await w.call('invites.link', { gameId }, ORG)) as string
    const { answer, trips } = await far(w.deps)(RAE, 'invites.redeem', { code })
    expect(answer).toEqual({ ok: true, value: { kind: 'joined', gameId } })
    expect(trips).toBeLessThanOrEqual(8)
  })

  test('the calls a page makes as it opens and plays', async () => {
    const w = await linked()
    const { gameId } = w
    const ask = far(w.deps)
    for (const [name, args, most] of [
      ['games.listMine', {}, 3],
      ['games.get', { gameId }, 2],
      ['games.names', { gameId }, 3],
      ['games.waiting', { gameId }, 2],
      ['entities.locate', { kind: 'pilot', id: 'nowhere' }, 3],
      ['channelBindings.mine', {}, 3],
      ['channelBindings.current', { gameId }, 2]
    ] as const) {
      const { answer, trips } = await ask(GM, name, args)
      expect(answer?.ok).toBe(true)
      expect({ name, trips: Math.max(trips, most) }).toEqual({ name, trips: most })
    }
  })
})
