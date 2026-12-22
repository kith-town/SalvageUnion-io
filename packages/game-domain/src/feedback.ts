/**
 * Feedback's words and its GitHub issue (ADR-057): what "Suggest or report"
 * and `/su feedback` hold a note to, and the issue a note becomes. The desk
 * itself is the kit's (`kithtown/worker/feedback`); these are SU's settings
 * and words for it.
 */

import type { FeedbackKind } from 'kithtown/worker/feedback'
import { feedbackPage } from 'kithtown/worker/feedback'

/** What a piece of feedback is: an idea, or something broken. */
export type { FeedbackKind }

/** Where a piece of feedback came from: the app's "Suggest or report", or `/su feedback`. */
export type FeedbackSource = 'app' | 'bot'

/** Where the issues go. Public: the form says so. */
export const FEEDBACK_REPO = 'kith-town/SalvageUnion-io'

/** The note's length bounds, in characters. */
export const FEEDBACK_MIN = 10
export const FEEDBACK_MAX = 2000

/** How many notes one sender may send in a day. */
export const FEEDBACK_DAILY_LIMIT = 5

/** What the sender is told once a note is in. */
export const FEEDBACK_THANKS = 'Thank you! Your note is on its way to the workshop.'

/** Why a note was refused, worded for the sender. */
export const FEEDBACK_REFUSAL = {
  short: `Say a little more: at least ${FEEDBACK_MIN} characters.`,
  long: `That is over ${FEEDBACK_MAX} characters. Trim it a little.`,
  limit: `That is ${FEEDBACK_DAILY_LIMIT} notes today. Thank you! Send more tomorrow.`
} as const

/** The app's own doors, retired ones too: what follows can be a private id or an invite's token. */
const APP_DOORS = /^\/(build|campaigns|dashboard|games|invite|join|mediator|p|play|s|sheet)(?=\/|$)/

/** The Training Bay's shelves, which are safe to name. */
const SHELF = /^\/build\/(crawlers|encounters|mechs|npcs|patterns|pilots|starter)(?=\/|$)/

/**
 * The page a note was sent from, as its public issue names it: a site path
 * without its query, and inside the app only the door or the shelf
 * (`/campaigns/`, `/build/pilots/`), so nobody's sheet or invite is published.
 */
export function pagePath(raw: string | undefined): string | null {
  const path = feedbackPage(raw)?.split('?')[0]
  if (!path) return null
  const [door] = SHELF.exec(path) ?? APP_DOORS.exec(path) ?? []
  return door ? `${door}/` : path
}

/** Each source's "Sent from …" words on the issue. */
export const FEEDBACK_SOURCES: Readonly<Record<FeedbackSource, string>> = {
  app: 'the app’s Suggest or report',
  bot: 'the Discord bot (/su feedback)'
}
