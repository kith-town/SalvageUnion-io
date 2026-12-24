/**
 * Where a reader reports something wrong: an email to feedback@salvageunion.io,
 * its subject and body filled in, so a crash or a correction arrives saying
 * where it came from. The reader sees it in their own mail app before sending.
 */

import { FEEDBACK_TO } from 'game-domain/feedbackAddress'

/** The most of `body` a link carries: mail apps drop a link much past 2,000 characters. */
const BODY_MAX = 1000

/** `text` safe to encode: half an emoji, which an error's cut-off message can end in, throws. */
const encode = (text: string) => encodeURIComponent(text.replace(/\p{Surrogate}/gu, '\uFFFD'))

/** A new email to us with `subject` and `body` filled in, a long body cut. */
export function reportMailto({ subject, body }: { subject: string; body: string }): string {
  // Not URLSearchParams: a mail app shows its `+` for a space as a plus.
  const kept = body.length > BODY_MAX ? `${body.slice(0, BODY_MAX)}…` : body
  return `mailto:${FEEDBACK_TO}?subject=${encode(subject)}&body=${encode(kept.replace(/\n/g, '\r\n'))}`
}

/** What a crash screen copies and reports: where, which build, when and the error. */
export function crashDetails(
  error: unknown,
  {
    route,
    build = import.meta.env.VITE_COMMIT_REF ?? 'unversioned',
    at
  }: { route: string; build?: string; at: Date }
): string {
  const what = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  // The error last: a long one is cut in an email, and takes nothing else with it.
  return [`Route: ${route}`, `Build: ${build}`, `Time: ${at.toISOString()}`, `Error: ${what}`].join(
    '\n'
  )
}
