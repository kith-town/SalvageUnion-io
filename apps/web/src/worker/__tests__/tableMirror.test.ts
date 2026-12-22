import { describe, expect, it } from 'bun:test'
import type { TableEvent } from '../../rooms/game/events'
import { TableMirror } from '../tableMirror'

/** A burst of table events posted to the bound channel as one message. */

const event = (id: string, text: string, more: Partial<TableEvent> = {}): TableEvent =>
  ({ _id: id, kind: 'join', text, ts: 1, ...more }) as TableEvent

describe('the mirror to a bound channel', () => {
  it('posts a burst once, a merged repeat as it reads last, and nothing private', () => {
    const posted: string[][] = []
    const mirror = new TableMirror(lines => posted.push(lines.map(line => line.text)))
    mirror.flush()
    mirror.add([event('e-1', 'Heat 1'), event('e-2', 'Secret', { private: true })])
    mirror.add([event('e-1', 'Heat 3'), event('e-3', 'Joined')])
    expect(posted).toEqual([])
    mirror.flush()
    mirror.flush()
    expect(posted).toEqual([['Heat 3', 'Joined']])
  })
})
