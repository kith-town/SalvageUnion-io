/**
 * Every wizard step opens at the top with focus on its heading (WCAG 2.4.3),
 * the first included where another page of the app led here (the chooser, left
 * scrolled). A builder the browser opened afresh moves no focus: the keyboard
 * starts at the top of the page, as on any other. A step whose one ask is a
 * field opens on it instead (`focusId`: the NPC's name on a template's one
 * page, r6 B3). A press that disables its own button hands the focus on
 * (`useFocusKeptOnDisable`).
 */

import { useEffect, useRef } from 'react'
import { arrivedInApp } from '../../lib/arrivalFocus'
import { useFocusKeptOnDisable } from './useFocusKeptOnDisable'

export function useStepFocus(active: number, focusId: string | undefined) {
  const headingRef = useRef<HTMLHeadingElement | null>(null)
  const shownStep = useRef<number | null>(null)
  useFocusKeptOnDisable()
  useEffect(() => {
    if (shownStep.current === active) return
    const fresh = shownStep.current === null && !arrivedInApp()
    shownStep.current = active
    window.scrollTo(0, 0)
    const field = focusId === undefined ? null : document.getElementById(focusId)
    if (fresh && !field) return
    ;(field ?? headingRef.current)?.focus({ preventScroll: true })
  }, [active, focusId])
  return headingRef
}
