/**
 * The Mediator's plan as it is typed (MD4-01): a draft that saves itself a
 * moment after typing stops, when a field is left, and when the page is
 * hidden or left, so a note is never lost to a refresh, a locked phone or a
 * closed tab; one whose save never landed is here again when the page is next
 * opened (`planDesk.ts`). `sign` says where the last edit was and whether it is kept.
 *
 * A save says which plans it may replace (`was`). When another screen saved a
 * different one first, the room keeps that and answers it: the draft stays,
 * nothing more is saved, and `moved` asks which of the two to keep (`choose`).
 * With nothing unsaved here, the screen follows the kept plan as it changes.
 */

import type { GamePlan } from 'game-domain/schemas/gamePlan'
import { EMPTY_GAME_PLAN } from 'game-domain/schemas/gamePlan'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from '../../../components/index'
import { useMyPerson } from '../../../lib/auth/session'
import { planVersion } from '../../../lib/games/planVersion'
import { reportWriteFailure } from '../../../lib/runWrite'
import { componentsCopy } from '../../../messages/components'
import { playGamesCopy } from '../../../messages/play-games'
import {
  keepCopy,
  newSaveId,
  planDesk,
  planDeskChanged,
  planDeskKey,
  planKept,
  showPlanDesk
} from '../../../replica/planDesk'
import type { RoomCallOptions } from '../../../replica/roomCalls'
import { gamesReadAt, useGamesCall } from '../../../replica/roomCalls'
import { roomChangeCount } from '../../../replica/roomChanges'

/** How long typing rests before the draft is saved. */
const PLAN_AUTOSAVE_MS = 800

/** Where the last edit was (`notes`, or a session's id) and how far its save has got. */
export type PlanSaveSign = { at: string; state: 'saving' | 'saved' | 'failed' }

export function usePlanDraft(gameId: string, kept: GamePlan | null | undefined) {
  const setPlan = useGamesCall('plan.set', { gameId })
  const key = planDeskKey(useMyPerson(), gameId)
  const desk = planDesk(key)
  const keptNow = useRef(kept)
  keptNow.current = kept
  const subscribe = useCallback(
    (draw: () => void) => {
      desk.views.add(draw)
      return () => desk.views.delete(draw)
    },
    [desk]
  )
  const draft = useSyncExternalStore(subscribe, () => desk.draft)
  const moved = useSyncExternalStore(subscribe, () => desk.newer !== null)
  const [sign, setSign] = useState<PlanSaveSign | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** The plan the Undo toast stands for, while it is still the plan. */
  const chosen = useRef<number | null>(null)
  const toastId = `plan-moved-${gameId}`

  /** Send a plan; false when another screen's was kept instead, and the draft waits for `choose`. */
  const send = useCallback(
    async (plan: GamePlan, options?: RoomCallOptions): Promise<boolean> => {
      const version = planVersion(plan)
      const was = [...desk.known.keys()]
      const { unanswered } = desk
      const saveId = unanswered?.version === version ? unanswered.saveId : newSaveId()
      const save = ++desk.saves
      desk.known.set(version, save)
      desk.unanswered = null
      desk.sending += 1
      keepCopy(key, desk, plan, saveId)
      try {
        const newer = await setPlan({ plan, was, saveId }, options)
        desk.answeredAt = roomChangeCount()
        desk.unanswered = null
        // A later save from here that landed first is no other screen's.
        if (!newer || desk.known.has(planVersion(newer))) {
          desk.landed = plan
          planKept(desk, save)
          const now = planVersion(newer ?? plan)
          if (!desk.known.has(now)) desk.known.set(now, save)
          return true
        }
        desk.draft ??= plan
        desk.dirty = true
        desk.newer = newer
        if (desk.views.size === 0) toast(playGamesCopy('planMovedAway'))
        return false
      } catch (err) {
        // With a later save out, the same words typed since are new: they go under a new name.
        if (save === desk.saves) desk.unanswered = { saveId, version }
        // Still unsaved: the next edit, blur or leave tries again.
        if (desk.draft === plan) desk.dirty = true
        throw err
      } finally {
        desk.sending -= 1
        planDeskChanged(key, desk)
      }
    },
    [desk, key, setPlan]
  )

  /** Save what is typed, if anything is unsaved. `leaving`: the page is going, so the request must outlive it. */
  const flush = useCallback(
    (leaving = false) => {
      if (timer.current !== null) clearTimeout(timer.current)
      timer.current = null
      const plan = desk.draft
      if (!desk.dirty || plan === null) return
      if (desk.newer !== null) return keepCopy(key, desk, plan, newSaveId())
      desk.dirty = false
      send(plan, leaving ? { keepalive: true } : undefined).then(
        isKept =>
          setSign(was => {
            if (was === null || (isKept && desk.dirty)) return was
            return { ...was, state: isKept ? 'saved' : 'failed' }
          }),
        (err: unknown) => {
          setSign(was => (was === null ? was : { ...was, state: 'failed' }))
          reportWriteFailure(err)
        }
      )
    },
    [desk, key, send]
  )

  /** Save once typing rests. */
  const rest = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = setTimeout(flush, PLAN_AUTOSAVE_MS)
  }, [flush])

  /** The plan is another one now: the toast's Undo would write over it. */
  const forgetUndo = useCallback(() => {
    if (chosen.current === null) return
    chosen.current = null
    toast.dismiss(toastId)
  }, [toastId])

  /** The draft is `next`, unsaved. */
  const hold = (next: GamePlan) => {
    forgetUndo()
    desk.draft = next
    desk.dirty = true
    planDeskChanged(key, desk)
  }

  /** Typing: the draft changes now and is saved once typing rests. */
  const edit = (next: GamePlan, at: string) => {
    hold(next)
    setSign({ at, state: moved ? 'failed' : 'saving' })
    rest()
  }

  /** A change that is whole at once (a session added): kept at once. */
  const write = (next: GamePlan) => {
    hold(next)
    flush()
  }

  /**
   * A confirmed removal, from the plan as it is by now (it may have changed
   * while the dialog asked): saved at once, a failure its caller's to say,
   * and the plan is as it was.
   */
  const remove = async (from: (plan: GamePlan) => GamePlan) => {
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = null
    const before = desk.draft
    const next = from(before ?? keptNow.current ?? EMPTY_GAME_PLAN)
    hold(next)
    if (desk.newer !== null) return
    desk.dirty = false
    try {
      await send(next)
    } catch (err) {
      if (desk.draft === next) {
        desk.draft = before
        desk.dirty = before !== null && before !== desk.landed
        planDeskChanged(key, desk)
        if (desk.dirty) rest()
      }
      throw err
    }
  }

  /** Go on with one of the two plans; the toast's Undo goes back to the other. */
  const choose = (which: 'mine' | 'newer') => {
    const { draft: mine, newer } = desk
    if (mine === null || newer === null) return
    desk.newer = null
    desk.known = new Map([[planVersion(newer), 0]])
    setSign(null)
    if (which === 'mine') write(mine)
    else {
      desk.draft = newer
      desk.landed = newer
      desk.dirty = false
      planDeskChanged(key, desk)
    }
    chosen.current = planVersion(which === 'mine' ? mine : newer)
    toast(playGamesCopy(which === 'mine' ? 'planKeptMine' : 'planUsedNewer'), {
      id: toastId,
      action: {
        label: componentsCopy('undo'),
        onClick: () => {
          if (chosen.current !== null) write(which === 'mine' ? newer : mine)
        }
      }
    })
  }

  // The kept plan changed: with nothing unsaved here, the screen shows it.
  useEffect(() => {
    // Read before a save from here was answered: a newer read is on its way.
    if (!kept || gamesReadAt('plan.get', { gameId }) <= desk.answeredAt) return
    if (desk.newer !== null) {
      // Changed once more before the answer: the newer plan on offer is the newest.
      desk.newer = kept
      return
    }
    if (desk.dirty || desk.sending > 0) return
    const version = planVersion(kept)
    if (version !== chosen.current) forgetUndo()
    desk.known = new Map([[version, 0]])
    desk.draft = null
    planDeskChanged(key, desk)
  }, [kept, gameId, key, desk, forgetUndo])

  // The page asks before it is closed on a draft that waits for an answer.
  useEffect(() => {
    if (!moved) return
    forgetUndo()
    setSign(was => (was === null ? was : { ...was, state: 'failed' }))
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [moved, forgetUndo])

  useEffect(() => {
    showPlanDesk(key, desk)
    // A save that failed as the last page was left is tried again.
    if (desk.dirty) desk.unanswered === null ? rest() : flush()
    const leave = () => flush(true)
    const hidden = () => {
      if (document.visibilityState === 'hidden') leave()
    }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', leave)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', leave)
      // Leaving for another page of the app: save what is still unsaved.
      flush()
      setSign(null)
      forgetUndo()
      planDeskChanged(key, desk)
    }
  }, [desk, key, flush, rest, forgetUndo])

  return { draft, sign, moved, edit, write, remove, flush, choose }
}
