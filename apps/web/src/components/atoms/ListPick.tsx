import type { ComponentPropsWithRef } from 'react'
import { cn } from '../../lib/cn'
import { FOCUS_RING } from './interaction'

/**
 * LIST PICK — one line of a list the reader picks from, whole width: the look
 * no `Button` Size draws (hard rule R16), a name over its quiet line with what
 * it costs at the end, ruled off from the next, never a Button's frame or
 * caps. A sheet's Roll lists what there is to roll with it.
 */
export function ListPick({
  className,
  children,
  ...button
}: Omit<ComponentPropsWithRef<'button'>, 'type'>) {
  return (
    <button type="button" className={cn(FOCUS_RING, className)} {...button}>
      {children}
    </button>
  )
}
