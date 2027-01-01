/**
 * Asks the player which to keep where one value was changed in two places, in
 * the kit's dialog (`kithtown/ui/save-ask`). The room's stands until they say;
 * theirs goes up as a new edit. Closed, the question stays on the device and
 * is asked again on the next load.
 */

import type { SaveAsks } from 'kithtown/ui/save-ask'
import { useEffect } from 'react'
import { reportWriteFailure } from '../../lib/runWrite'
import { useGameData } from '../../lib/useGameData'
import { applyAgain } from '../../replica/asideEdits'
import { dropAside, onSetAside, openQuestions } from '../../replica/outbox'
import { subscribe } from '../../replica/replica'
import { subscribeSync, syncStatus } from '../../replica/sync'
import { useUnits } from '../../replica/units'
import type { Question } from '../../replica/waitingEdits'
import { isSettled, questionWords, refusedPatch } from './refusedEdits.model'

type Asked = { id: string; question: Question }

/** The open questions while the room can take an answer, each until it has one. */
function asksNow(): SaveAsks<Asked> {
  const answered = new Set<Question>()
  const listeners = new Set<() => void>()
  const tell = () => {
    for (const listener of [...listeners]) listener()
  }
  return {
    subscribe: listener => {
      listeners.add(listener)
      // The account's value is the sheet's, which another screen may change while this is open.
      const stops = [onSetAside(listener), subscribeSync(listener), subscribe(listener)]
      return () => {
        listeners.delete(listener)
        for (const stop of stops) stop()
      }
    },
    asks: () =>
      syncStatus() !== 'live'
        ? []
        : openQuestions().flatMap(question => {
            const { unit, op, ask } = question
            const now = useUnits.getState().get(unit, op.unitId) as Record<string, unknown> | null
            // Answered, its character gone, or the same on both sides by now.
            if (answered.has(question) || now === null) return []
            if (Object.keys(refusedPatch(question, now)).length === 0) return []
            return [{ id: JSON.stringify([op.id, ask.mine, ask.theirs]), question }]
          }),
    answer: ({ question }, keep) => {
      answered.add(question)
      const done = keep === 'mine' ? applyAgain(question, refusedPatch) : dropAside(question.op.id)
      done.catch(err => {
        answered.delete(question)
        reportWriteFailure(err)
        tell()
      })
    }
  }
}

export function AskWhichToKeep() {
  // The words name the book's things, so they wait for it; failed, the fields alone.
  const { ready, error } = useGameData()
  const canSay = ready || error !== null
  useEffect(() => {
    if (!canSay) return undefined
    let stop: (() => void) | undefined
    let gone = false
    let loading = false
    const list = asksNow()
    const settle = () => {
      if (syncStatus() !== 'live') return
      for (const question of openQuestions())
        if (isSettled(question, useUnits.getState()))
          dropAside(question.op.id).catch(reportWriteFailure)
    }
    const stops = [onSetAside, subscribeSync, subscribe].map(hear => hear(settle))
    settle()
    const load = () => {
      if (loading || syncStatus() !== 'live') return
      loading = true
      void import('kithtown/ui/save-ask').then(
        ({ askWhichToKeep }) => {
          if (!gone)
            stop = askWhichToKeep(list, ({ question }) =>
              questionWords(question, useUnits.getState())
            )
        },
        // Not loaded as the line died: once more when it is back.
        () => {
          loading = false
        }
      )
    }
    const again = subscribeSync(load)
    load()
    return () => {
      gone = true
      again()
      for (const off of stops) off()
      stop?.()
    }
  }, [canSay])
  return null
}
