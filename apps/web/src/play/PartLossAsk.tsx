/**
 * PartLossAsk — "Which one?" after a roll that destroys a System or a Module
 * (`partLoss.model.ts`): a line on the screen's strip, where a Down unit's
 * roll is asked for too, whose press opens the parts still standing. The one
 * picked is marked Destroyed, with its Undo, and the Feed says so. Skip
 * marks nothing: the table may rule it otherwise (ADR-007).
 */

import { sameCopies } from 'game-domain/itemCopies'
import type { ItemCondition } from 'game-domain/schemas/itemCondition'
import type { Mech } from 'game-domain/schemas/mech'
import type { CSSProperties } from 'react'
import { useEffect, useState } from 'react'
import { ConfirmDialog } from '../components/app'
import { Button, Toggle, toast, tokens } from '../components/index'
import { runWrite } from '../lib/runWrite'
import { loadoutTurn, writeInTurn } from '../lib/writeInTurn'
import { componentsCopy } from '../messages/components'
import { libCargoCopy } from '../messages/lib-cargo'
import { playLossCopy } from '../messages/play-loss'
import { PLAY_TXN } from '../replica/provenance'
import type { Loss, LostKind, StandingPart } from './partLoss.model'
import {
  askAgain,
  conditionPatch,
  settleAll,
  settleLoss,
  standingParts,
  useLoss
} from './partLoss.model'
import type { PlayStore } from './play.model'
import { recordPlayChange } from './playRolls.model'
import { setScreenNotices } from './tableStripSlot.model'

const CHOICES = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[4]
} satisfies CSSProperties

export function PartLossAsk({
  mech,
  store,
  canWrite
}: {
  mech: Mech
  store: PlayStore
  canWrite: boolean
}) {
  const loss = useLoss(canWrite ? mech.id : null)
  const [asking, setAsking] = useState<Loss | null>(null)
  const { id, name } = mech
  const owed = loss !== null && standingParts(mech, loss.kind).length > 0 ? loss : null
  // With none left standing there is nothing to choose: it is settled, so the next is asked.
  useEffect(() => {
    if (loss !== null && owed === null) settleAll(id, loss.kind)
  }, [loss, owed, id])
  useEffect(() => {
    if (owed === null) return
    const title =
      owed.kind === 'system'
        ? playLossCopy('lostSystem', { mech: name })
        : playLossCopy('lostModule', { mech: name })
    setScreenNotices('loss', [
      {
        key: `loss:${id}`,
        kind: 'down',
        rank: 'down',
        ts: Date.now(),
        title,
        actions: (
          <>
            <Button variant="primary" size="compact" onClick={() => setAsking(owed)}>
              {owed.kind === 'system' ? playLossCopy('chooseSystem') : playLossCopy('chooseModule')}
            </Button>
            <Button
              size="compact"
              title={playLossCopy('skipLoss')}
              onClick={() => settleLoss(owed)}
            >
              {playLossCopy('skip')}
            </Button>
          </>
        ),
        sig: `loss:${id}:${title}`
      }
    ])
    return () => setScreenNotices('loss', [])
  }, [owed, id, name])

  /**
   * Mark one part, as the Mech stands when the loadout's turn comes; `from`
   * says what its key named, and what it must still read to be marked. False,
   * and said, where the part is another by now.
   */
  const mark = (
    of: LostKind,
    key: string,
    condition: ItemCondition,
    from: { seen: Mech; was?: ItemCondition }
  ): Promise<boolean> =>
    writeInTurn(loadoutTurn(id), async () => {
      const now = store.get('mech', id) ?? mech
      const conditions = (of === 'system' ? now.systemConditions : now.moduleConditions) ?? {}
      const moved =
        !sameCopies(now, from.seen, key) || (from.was !== undefined && conditions[key] !== from.was)
      if (moved) {
        toast(libCargoCopy('partIsGone'))
        return false
      }
      await store.update('mech', id, conditionPatch(now, of, key, condition), PLAY_TXN)
      return true
    })

  async function destroy(loss: Loss, { part, seen: shown }: PickedPart) {
    const of = loss.kind
    if (!(await mark(of, part.key, 'destroyed', { seen: shown }))) return
    const seen = store.get('mech', id) ?? mech
    const restore = async () => {
      const was = part.damaged ? 'damaged' : 'intact'
      const restored = await mark(of, part.key, was, { seen, was: 'destroyed' })
      if (restored) recordPlayChange(playLossCopy('restoredFeed', { name: part.name, mech: name }))
      return restored
    }
    // Rolled again for the same unit: that roll destroyed it, so it can stand again.
    settleLoss(loss, () =>
      toast(playLossCopy('rolledAgain', { name: part.name }), {
        id: `loss:${id}`,
        action: { label: playLossCopy('restoreIt'), onClick: () => runWrite(restore) }
      })
    )
    const line = playLossCopy('destroyedFeed', { name: part.name, mech: name })
    recordPlayChange(line)
    toast(line, {
      id: `loss:${id}`,
      action: {
        label: componentsCopy('undo'),
        onClick: () =>
          runWrite(async () => {
            // The loss still stands: it asks again which part it takes.
            if (await restore()) askAgain(loss)
          })
      }
    })
  }

  return asking === null ? null : (
    <LossDialog
      kind={asking.kind}
      mech={mech}
      onClose={() => setAsking(null)}
      onDestroy={pick => destroy(asking, pick)}
    />
  )
}

/** The part picked, and the Mech it was picked on: what its key named then. */
type PickedPart = { part: StandingPart; seen: Mech }

/** A part as the player tells it from its twins: its Uses left, then Damaged. */
function choiceName({ name, damaged, uses }: StandingPart): string {
  const said = uses ? playLossCopy('usesPart', { name, ...uses }) : name
  return damaged ? playLossCopy('damagedPart', { name: said }) : said
}

function LossDialog({
  kind,
  mech,
  onClose,
  onDestroy
}: {
  kind: LostKind
  mech: Mech
  onClose: () => void
  /** Mark it; a refused write stays on the dialog. */
  onDestroy: (pick: PickedPart) => Promise<void>
}) {
  const [last, setPicked] = useState<PickedPart | null>(null)
  const parts = standingParts(mech, kind)
  // A copy off or on since moves the keys, so the pick may name another: it is made again.
  const stands =
    last !== null &&
    sameCopies(mech, last.seen, last.part.key) &&
    parts.some(part => part.key === last.part.key)
  const picked = stands ? last : null
  return (
    <ConfirmDialog
      open
      onOpenChange={open => {
        if (!open) onClose()
      }}
      title={kind === 'system' ? playLossCopy('whichSystem') : playLossCopy('whichModule')}
      body={
        <>
          <span>{playLossCopy('whoChooses')}</span>
          <span style={CHOICES}>
            {parts.map(part => (
              <Toggle
                key={part.key}
                size="mini"
                pressed={picked?.part.key === part.key}
                onClick={() => setPicked({ part, seen: mech })}
              >
                {choiceName(part)}
              </Toggle>
            ))}
          </span>
        </>
      }
      confirmLabel={playLossCopy('destroy')}
      describeError={error =>
        error instanceof Error && error.message !== '' ? error.message : playLossCopy('pickOne')
      }
      onConfirm={async () => {
        if (picked === null) throw new Error(playLossCopy('pickOne'))
        await onDestroy(picked)
      }}
    />
  )
}
