/**
 * What the Campaigns refuse, in the log: a refused call answers 200 and a refused act only its own
 * socket, so nothing else shows what players were told no to. The name of the call and the reason
 * alone: never who asked, or what they sent.
 */

import type { ServerMessage } from '../rooms/protocol'

/** An id, or words somebody wrote: a reason may quote either. */
const THEIRS = /“[^”]*”|"[^"]*"|\b(?=[\w:-]*\d)[\w:-]{6,}/g

export function logRefused(call: string, reason: string): void {
  console.info(JSON.stringify({ refused: call, reason: reason.replace(THEIRS, '…') }))
}

/** A room's answer as its socket hears it, logged when it is a no. */
export function told(call: string, message: ServerMessage): string {
  if (message.type === 'refused' || message.type === 'declined') logRefused(call, message.reason)
  return JSON.stringify(message)
}

/** What an act is called, if `acts` has it: any other name is a client's own words. */
export const actName = (acts: object, name: string): string =>
  Object.hasOwn(acts, name) ? name : 'unknown'
