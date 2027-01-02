/** What a Mediator changed on a player's sheet, as the line over it names it (`GmNews`). */

import type { EntityLogRow } from '../../rooms/ops'
import type { LogChange } from './changeLog.model'
import { logChanges } from './changeLog.model'
import { changedName } from './logLines.model'

export type GmEdit = Pick<LogChange, 'id' | 'ts' | 'fields' | 'reversed' | 'reverses'>

/** The Mediator's edits that landed, newest first. */
export const gmEditsOf = (rows: readonly EntityLogRow[]): GmEdit[] =>
  logChanges(rows).filter(change => change.gmEdit === true && change.state === 'applied')

/** The fields whose change is a toast as it lands (`VITALS`, `rooms/game/eventLines.ts`). */
const TOASTED: ReadonlySet<string> = new Set([
  'currentHP',
  'currentAP',
  'currentSP',
  'currentEP',
  'currentHeat'
])

/** Whether their toasts said all that `news` did. */
export const allToasted = (news: readonly GmEdit[]): boolean =>
  news.every(edit => edit.fields.every(({ field }) => TOASTED.has(field)))

/** What `news` changed, each once. One taken back since, and the taking back, say nothing. */
export function namesOfNews(news: readonly GmEdit[]): string[] {
  const ids = new Set(news.map(edit => edit.id))
  const stands = news.filter(
    ({ reversed, reverses }) => !reversed && !(reverses && ids.has(reverses.id))
  )
  return [...new Set(stands.flatMap(edit => edit.fields.map(({ field }) => changedName(field))))]
}
