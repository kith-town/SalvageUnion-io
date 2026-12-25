/** The words of a Game's Safety Protocols: the Stop Sign on its pages (ADR-054). */

import { messages } from './define'

export const playSafetyCopy = messages({
  runner: 'Mediator',
  offlineSayAloud: 'You’re offline. Say it out loud.',
  offlineBand: 'You’re offline. This may be out of date.',
  pausedYours: 'You showed the Stop Sign. Only the Mediator can see it was you.',
  notInDiscord: 'It didn’t post to Discord. Say it out loud.',
  liftedYours: 'Your Stop Sign is lifted. Play resumes.',
  didNotReachTheTable: 'The Stop Sign may not have gone through. Say it out loud.',
  couldNotShow: 'The Stop Sign didn’t work. Say it out loud.',
  couldNotResume: 'Play could not be resumed. Try again.',
  toolsUnread: 'The lines and veils could not be read. Try again in a moment.',
  toolsUnsaved: 'That could not be sent. Try again in a moment.'
})
