/** The words of apps/web/src/components/containers: the message catalogue (ADR-054). */

import { messages } from './define'

export const containersCopy = messages({
  thatDidNotWork: 'That did not work. Try again.',
  signInDidNotFinish: 'Sign-in did not finish. Try again.',
  signInKithAway:
    'Kith.town isn’t answering just now, so you can’t sign in. Everything else here still works. Try again soon.',
  savedBuilds: 'saved builds',
  collapse: 'Collapse {name}',
  expand: 'Expand {name}'
})
