/**
 * What floats over a page of the app: the Stop Sign at its lower left, Undo and
 * Roll at its lower right. They hang from a strip of no height drawn between the page
 * and its foot (`AfloatStrip`, in the root, before the page in the document so the
 * keyboard reaches them early), which keeps to the window's foot
 * while the page scrolls and comes to rest over the footer, never on it
 * (`styles/afloat.css`).
 */

import type { ReactNode } from 'react'
import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'

const STRIP_ID = 'su-afloat'

export function AfloatStrip() {
  return <div id={STRIP_ID} className="su-afloat" />
}

/** Hangs `children` from the strip; with none in the page, they stand where they are. */
export function Afloat({ children }: { children: ReactNode }) {
  // `undefined` until it is looked for, before the first paint.
  const [strip, setStrip] = useState<HTMLElement | null>()
  useLayoutEffect(() => {
    setStrip(document.getElementById(STRIP_ID))
  }, [])
  if (strip === undefined) return null
  return strip === null ? children : createPortal(children, strip)
}
