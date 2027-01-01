/**
 * What "+ New Game" asks Kith.town before its own dialog opens (`LinkToKith`
 * draws it; kith.md §12). The Worker refuses the same things
 * (`newGame`, `worker/shared/gameCalls.ts`): this is the way through, not the lock.
 */

import type { LinkChoice } from 'kithtown/kith/ui/react/link-dialog'
import { useRef, useState } from 'react'
import { useServerAction } from '../../lib/connection/useServerAction'
import { buildGamesCopy } from '../../messages/build-games'
import type { GameCallResult } from '../../replica/roomCalls'
import { roomCall } from '../../replica/roomCalls'

type Start = GameCallResult<'kith.start'>

/** A campaign they run on Kith.town. */
export type KithTable = Start['tables'][number]

export type LinkingToKith = {
  /** "+ New Game" was pressed. */
  ask: () => void
  open: boolean
  /** What the dialog is drawn from: Kith.town's last answer. */
  start: Start
  pending: boolean
  /** Why their link was not kept, or Kith.town not asked again. */
  error: string | null
  choose: (choice: LinkChoice) => void
  retry: () => void
  close: () => void
}

/** Whether there is anything to ask: else New Game opens at once. */
const asks = ({ linked, away, tables }: Start) => away || !linked || tables.length > 0

/** The kit's element comes with an answer it is drawn for: without it nothing would show. */
async function askKith(args: { link?: true }): Promise<Start> {
  const start = await roomCall('kith.start', args)
  if (asks(start)) await import('kithtown/kith/ui/link-dialog')
  return start
}

/** `onReady` opens New Game, with the campaign they picked for it or null for a new one. */
export function useLinkToKith(onReady: (picked: KithTable | null) => void): LinkingToKith {
  const [open, setOpen] = useState(false)
  const [start, setStart] = useState<Start>({ linked: false, away: false, tables: [] })
  const failure = buildGamesCopy('startNotAsked')
  const look = useServerAction(() => askKith({}), { failure, reads: true, toastId: 'kith-start' })
  // The dialog is over the page's toasts, so Try again says its own failure in it.
  const again = useServerAction(() => askKith({}), { failure, reads: true })
  const link = useServerAction(() => askKith({ link: true }), { failure, reads: true })
  // Closed while Kith.town was still answering: the answer opens nothing.
  const asked = useRef(0)

  function show(next: Start) {
    setStart(next)
    setOpen(true)
  }

  function ready(picked: KithTable | null) {
    setOpen(false)
    onReady(picked)
  }

  async function ask(action: typeof look) {
    const mine = ++asked.current
    link.clearError()
    again.clearError()
    const answer = await action.run()
    if (!answer.ok || mine !== asked.current) return
    if (asks(answer.value)) show(answer.value)
    else ready(null)
  }

  async function choose({ campaignId }: LinkChoice) {
    if (!start.linked) {
      const answer = await link.run()
      if (!answer.ok) return
      if (answer.value.away) return show(answer.value)
    }
    ready(start.tables.find(table => table.campaignId === campaignId) ?? null)
  }

  return {
    // Never disabled meanwhile, which would lose the focus the dialog gives back.
    ask: () => {
      if (!look.pending) void ask(look)
    },
    open,
    start,
    pending: look.pending || again.pending || link.pending,
    error: again.error ?? link.error,
    choose: choice => void choose(choice),
    retry: () => void ask(again),
    close: () => {
      asked.current++
      setOpen(false)
    }
  }
}
