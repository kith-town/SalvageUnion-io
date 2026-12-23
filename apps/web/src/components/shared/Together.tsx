/**
 * Together — a page's parts, shown at once. Until every read inside it has its
 * first answer (`replica/awaited.ts`) they are laid out but not seen, so none
 * lands late and pushes the others down, and a quiet "Loading…" stands at
 * their head. It waits `HELD_MS` at most, then shows what is in; offline or
 * signed out nothing more is coming, so it does not wait. Once shown it stays
 * so, whatever is read again; one inside another holds that one too. The
 * page's foot waits with it (`app.css`).
 */

import type { ReactNode } from 'react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AwaitedContext, useAwaited } from '../../replica/awaited'
import { useSync } from '../../replica/syncContext'
import { loadingCopy } from '../containers/loadingCopy'

const HELD_MS = 4000

type TogetherProps = {
  /** A read asked above it, which its parts show, has not answered. */
  waiting?: boolean
  children: ReactNode
}

/** Holds the `Together` around it while `on`. */
function Awaited({ on }: { on: boolean }) {
  useAwaited(on)
  return null
}

export function Together({ waiting: above = false, children }: TogetherProps) {
  const { status } = useSync()
  const coming = status === 'live' || status === 'syncing'
  const [shown, setShown] = useState(!coming)
  const waiting = useRef(0)
  // Moves as the last part waited on answers, for the effect below to look again.
  const [answered, setAnswered] = useState(0)
  const hold = useCallback(() => {
    waiting.current += 1
    return () => {
      waiting.current -= 1
      if (waiting.current === 0) setAnswered(n => n + 1)
    }
  }, [])

  // The parts' own effects ran first: with nothing waited on, it is never painted held.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `answered` is the signal to look again
  useLayoutEffect(() => {
    if (!shown && (!coming || waiting.current === 0)) setShown(true)
  }, [shown, coming, answered])

  useEffect(() => {
    if (shown) return
    const timer = setTimeout(() => setShown(true), HELD_MS)
    return () => clearTimeout(timer)
  }, [shown])

  useAwaited(!shown)

  return (
    <AwaitedContext value={hold}>
      <Awaited on={above} />
      {shown ? null : (
        <p role="status" className="su-together__line">
          {loadingCopy()}
        </p>
      )}
      <div className="su-together" data-held={shown ? undefined : ''} aria-busy={!shown}>
        {children}
      </div>
    </AwaitedContext>
  )
}
