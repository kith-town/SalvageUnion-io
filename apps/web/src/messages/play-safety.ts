/** The words of a Game's Safety Protocols: the Stop Sign on its pages (ADR-054). */

import { messages } from './define'

export const playSafetyCopy = messages({
  runner: 'Mediator',
  offlineSayAloud: 'You are offline. Say it aloud; the table will not see it.',
  pausedBody:
    'Someone has shown the Stop Sign: the table is asked to pause, step out of character and talk it through. Nobody needs to justify it. Sheets stay usable.',
  pausedYours:
    'You showed the Stop Sign. The table sees it without your name; only the Mediator can ask who.',
  showWho: 'Show me who showed it',
  hideWho: 'Hide who showed it',
  shownBy: '{name} showed it. Only you are told.',
  notInDiscord: 'It did not reach Discord. Say it aloud to anyone following there.',
  resume: 'Resume play',
  liftedYours: 'Your Stop Sign is lifted. Play resumes.',
  didNotReachTheTable: 'The Stop Sign may not have reached the table. Say it aloud.',
  couldNotShow: 'The Stop Sign could not be shown. Say so out loud.',
  couldNotResume: 'Play could not be resumed. Try again.',
  toolsUnread: 'The lines and veils could not be read. Try again in a moment.',
  toolsUnsaved: 'That could not be sent. Try again in a moment.'
})
