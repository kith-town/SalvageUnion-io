/**
 * A stand-in room that keeps one unit by the rooms' own rule (`applyOp`), so a
 * test can have another screen change it first: an edit made on an older copy
 * is refused with the newer one, as `rooms/game/units.ts` answers.
 */

import type { OpInput } from 'game-domain/ops/applyOp'
import { applyOp } from 'game-domain/ops/applyOp'
import type { EntityRef } from 'game-domain/schemas/entity'
import { serve } from '../src/replica/replica'
import { RoomDeclined } from '../src/replica/roomSocket'
import type { RoomUnit } from '../src/rooms/protocol'
import { roomAnswer } from './roomsStub'

type Body = Record<string, unknown>

/** The account room, holding `body`; answers what it has now, and how another screen writes to it. */
export function mergingRoom(kind: EntityRef['type'], body: Body & { id: string }) {
  let unit: Parameters<typeof applyOp>[0] = { kind, body, headSeq: 1, fieldSeqs: {} }
  let others = 0
  const now = (): RoomUnit => ({
    kind,
    appId: body.id,
    gameId: null,
    owner: null,
    publicRead: false,
    body: unit.body as Body,
    headSeq: unit.headSeq,
    fieldSeqs: { ...unit.fieldSeqs },
    updatedAt: 0
  })
  const serveIt = () =>
    serve(
      'account',
      [],
      [
        {
          table: kind,
          row: unit.body as never,
          version: unit.headSeq,
          headSeq: unit.headSeq,
          fieldSeqs: { ...unit.fieldSeqs }
        }
      ]
    )
  const take = (op: OpInput) => {
    const result = applyOp(unit, op)
    if (!result.ok) {
      // The line brings what is newer before it brings the refusal.
      serveIt()
      throw new RoomDeclined('Changed first', result.reason === 'conflict' ? now() : undefined)
    }
    unit = result.unit
  }
  roomAnswer.submit = async ops => {
    for (const op of ops) take(op)
    serveIt()
    return undefined
  }
  roomAnswer.unit = now
  serveIt()
  return {
    body: () => unit.body as Body,
    /** Another screen's change lands; this page hears of it only if `told`. */
    theirs(patch: Body, told = false) {
      const op = { id: `theirs-${++others}`, unitId: body.id, baseSeq: unit.headSeq, at: 1 }
      take({ ...op, kind: 'manual', source: 'other-screen', patch })
      if (told) serveIt()
    }
  }
}
