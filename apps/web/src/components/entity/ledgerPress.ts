import type { MouseEvent } from 'react'

/**
 * A read row's press: anywhere on its line goes where its name does, with the
 * same keys held. Its own links and buttons act for themselves, and words
 * being selected are not a press.
 */
export function pressRow(event: MouseEvent<HTMLTableRowElement>) {
  if ((event.target as Element).closest('a,button,label,input')) return
  if (window.getSelection()?.toString()) return
  const link = event.currentTarget.querySelector<HTMLAnchorElement>('th a[href]')
  if (!link) return
  const { ctrlKey, metaKey, shiftKey } = event
  link.dispatchEvent(
    new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey, metaKey, shiftKey })
  )
}

/** A picker row's press: the whole line picks; its own controls (the radio's label, a stepper) act for themselves. */
export const pickRow = (pick: () => void) => (event: MouseEvent<HTMLTableRowElement>) => {
  if (!(event.target as Element).closest('label,button,a,input')) pick()
}
