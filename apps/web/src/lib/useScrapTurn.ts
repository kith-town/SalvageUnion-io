/**
 * A screen's writes that spend or refund a crawler's Scrap: each waits its turn
 * (`scrapTurn`), and while one is out the screen's spending buttons are off, so
 * a second press can never pay twice for what was meant once.
 */

import { useRef, useState } from 'react'
import { runWrite } from './runWrite'
import { scrapTurn, writeInTurn } from './writeInTurn'

export function useScrapTurn(crawlerId: string) {
  const [saving, setSaving] = useState(false)
  // Counted beside the state, so a press before the next render reads it too.
  const out = useRef(0)

  /** Run `write` when its turn comes, whatever this screen has out (an Undo). */
  const queue = (write: () => Promise<unknown>): void => {
    out.current += 1
    setSaving(true)
    runWrite(() =>
      writeInTurn(scrapTurn(crawlerId), write).finally(() => {
        out.current -= 1
        setSaving(out.current > 0)
      })
    )
  }

  /** Run `write` for a press, which does nothing while another is out. */
  const press = (write: () => Promise<unknown>): void => {
    if (out.current === 0) queue(write)
  }

  return { saving, press, queue }
}
