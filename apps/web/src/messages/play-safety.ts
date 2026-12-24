/** The words of a Game's Safety Protocols: the Stop Sign on its pages (ADR-054). */

import { messages } from './define'

export const playSafetyCopy = messages({
  runner: 'Mediator',
  offlineSayAloud: 'You are offline. Say it aloud; the table will not see it.',
  offlineBand: 'You are offline: this is how it last stood.',
  pausedYours:
    'You showed the Stop Sign. The table sees it without your name; only the Mediator can ask who.',
  notInDiscord: 'It did not reach Discord. Say it aloud to anyone following there.',
  liftedYours: 'Your Stop Sign is lifted. Play resumes.',
  didNotReachTheTable: 'The Stop Sign may not have reached the table. Say it aloud.',
  couldNotShow: 'The Stop Sign could not be shown. Say so out loud.',
  couldNotResume: 'Play could not be resumed. Try again.',
  toolsUnread: 'The lines and veils could not be read. Try again in a moment.',
  toolsUnsaved: 'That could not be sent. Try again in a moment.'
})
