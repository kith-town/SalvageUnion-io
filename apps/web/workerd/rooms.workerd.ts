import { evictDurableObject, runInDurableObject } from 'cloudflare:test'
import { exports as workerExports } from 'cloudflare:workers'
import { describe, expect, it, vi } from 'vitest'
import { PING, PONG } from '../src/rooms/presence'
import { ACCOUNT_ROOM, GAME_ROOM } from '../src/rooms/schemas'
import type { AccountRoom, GameRoom } from '../src/worker/rooms'

/** Typed here, not by `worker-configuration.d.ts`, whose main module drags in the app. */
const exports = workerExports as unknown as {
  AccountRoom: DurableObjectNamespace<AccountRoom>
  GameRoom: DurableObjectNamespace<GameRoom>
  default: Fetcher
}

describe('rooms', () => {
  it('each kind opens, migrated, over RPC', async () => {
    expect(await exports.AccountRoom.getByName('a').health()).toEqual({
      schema: ACCOUNT_ROOM.length
    })
    expect(await exports.GameRoom.getByName('g').health()).toEqual({ schema: GAME_ROOM.length })
  })

  it('migrates its own storage and keeps it across eviction', async () => {
    const room = exports.GameRoom.getByName('kept')
    await runInDurableObject(room, (_instance, state) => {
      state.storage.sql.exec('create table kept (x integer)')
    })
    await evictDurableObject(room)
    await runInDurableObject(room, (_instance, state) => {
      const tables = state.storage.sql
        .exec(
          "select name from sqlite_master where type = 'table' and name in ('kept', 'room_schema')"
        )
        .toArray()
      expect(tables.map(t => t.name).sort()).toEqual(['kept', 'room_schema'])
    })
  })

  it('answers the health route through the Worker', async () => {
    const res = await exports.default.fetch('https://salvageunion.io/__rooms/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      account: { schema: ACCOUNT_ROOM.length },
      game: { schema: GAME_ROOM.length }
    })
  })

  it('a line asked whether it is there is answered in the one word the page listens for', async () => {
    const room = exports.GameRoom.getByName('line')
    const res = await room.fetch('https://room/', {
      headers: { upgrade: 'websocket', 'x-su-member': 'player' }
    })
    const ws = res.webSocket
    if (ws === null) throw new Error('no socket')
    const heard: string[] = []
    ws.addEventListener('message', e => heard.push(String(e.data)))
    ws.accept()
    ws.send(PING)
    await vi.waitFor(() => expect(heard).toContain(PONG), { timeout: 2000, interval: 20 })
    ws.close(1000)
  })

  it('tells every socket who is here, and who has gone', async () => {
    const room = exports.GameRoom.getByName('table')
    const open = async (member: string, sits: boolean) => {
      const res = await room.fetch('https://room/', {
        headers: { upgrade: 'websocket', 'x-su-member': member }
      })
      const ws = res.webSocket
      if (ws === null) throw new Error('no socket')
      const heard: string[][] = []
      ws.addEventListener('message', e => {
        const message = JSON.parse(String(e.data))
        if (message.type === 'presence') heard.push(message.here)
      })
      ws.accept()
      if (sits) {
        ws.send(
          JSON.stringify({ type: 'act', id: 'sit', name: 'presence.here', args: { here: true } })
        )
      }
      return { ws, heard }
    }
    // Until each socket has heard it: a close reaches the room on its own time.
    const until = (check: () => void) => vi.waitFor(check, { timeout: 2000, interval: 20 })

    const watcher = await open('mediator', false)
    const player = await open('player', true)
    await until(() => {
      expect(watcher.heard.at(-1)).toEqual(['player'])
      expect(player.heard.at(-1)).toEqual(['player'])
    })

    player.ws.close(1000)
    await until(() => expect(watcher.heard.at(-1)).toEqual([]))
  })

  it('opens its player’s account socket on their Shelf, and no one else’s', async () => {
    const room = exports.AccountRoom.getByName('d-rook')
    const open = (member: string) =>
      room.fetch('https://room/', { headers: { upgrade: 'websocket', 'x-su-member': member } })
    expect((await open('d-wren')).status).toBe(403)
    const ws = (await open('d-rook')).webSocket
    if (ws === null) throw new Error('no socket')
    const heard: unknown[] = []
    ws.addEventListener('message', e => heard.push(JSON.parse(String(e.data))))
    ws.accept()
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(heard).toEqual([{ type: 'snapshot', units: [], records: expect.any(Object), links: [] }])
    ws.close(1000)
  })

  it('refuses a socket with no member token', async () => {
    const res = await exports.default.fetch('https://salvageunion.io/__rooms/games/g/socket', {
      headers: { upgrade: 'websocket' }
    })
    expect(res.status).toBe(403)
  })

  it('refuses an account socket with no session', async () => {
    const res = await exports.default.fetch('https://salvageunion.io/__rooms/account/socket', {
      headers: { upgrade: 'websocket' }
    })
    expect(res.status).toBe(403)
  })
})

describe('room backups', () => {
  it('a dump of one room restores into another, over RPC', async () => {
    const from = exports.GameRoom.getByName('backed-up')
    await runInDurableObject(from, (_instance, state) => {
      state.storage.sql.exec('create table if not exists notes (id text primary key, body text)')
      state.storage.sql.exec("insert into notes values ('n-1', 'Salvage')")
    })
    const dump = await from.dump()
    expect(dump.tables.notes).toEqual([{ id: 'n-1', body: 'Salvage' }])
    expect(Object.keys(dump.tables).some(table => table.startsWith('_cf_'))).toBe(false)
    const to = exports.GameRoom.getByName('restored')
    await runInDurableObject(to, (_instance, state) => {
      state.storage.sql.exec('create table if not exists notes (id text primary key, body text)')
    })
    await to.restore(dump)
    await runInDurableObject(to, (_instance, state) => {
      expect(state.storage.sql.exec('select * from notes').toArray()).toEqual([
        { id: 'n-1', body: 'Salvage' }
      ])
    })
  })
})
