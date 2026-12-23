/**
 * What a sheet's tests need of its pages: a body on its own (`MechSheet`) drawn
 * on one, a whole sheet's address set to one, and a card of its Sheet page.
 */

import type { ReactElement } from 'react'
import type { SheetTab } from '../sheetTab.model'
import { SheetTabContext } from '../sheetTab.model'

/** A sheet's body, on the page `tab`. */
export function onTab(tab: SheetTab, body: ReactElement): ReactElement {
  return <SheetTabContext.Provider value={tab}>{body}</SheetTabContext.Provider>
}

/** The test DOM's own address (happy-dom's `setURL`). */
const happyDOM = (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM

/** The address of the page `tab`, for a whole sheet drawn next; '' is the Sheet's. */
export function atTab(tab: SheetTab | ''): void {
  happyDOM.setURL(`http://localhost/${tab && `?tab=${tab}`}`)
}

/** The card headed `name` in a section of rule cards. */
export function ruleCard(name: string): HTMLElement {
  const card = [...document.querySelectorAll<HTMLElement>('.su-rule-card')].find(each =>
    each.querySelector('.su-rule-card__name')?.textContent?.startsWith(name)
  )
  if (!card) throw new Error(`no ${name} card`)
  return card
}
