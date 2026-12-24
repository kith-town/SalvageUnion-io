/** The words of apps/web/src/build/roster: the message catalogue (ADR-054), both areas' front doors (`FrontDoor`) included. */

import { messages } from './define'

export const rosterCopy = messages({
  buildPitchValue: 'Build your Pilot, your Mech and your Union Crawler.',
  buildPitchLede:
    'A guided build, one choice at a time, with every option cited to its page in the book.',
  buildPitchNote: 'Free with an account. Your sheets save to your account and open on any device.',
  continueDraft: 'Continue {label}',
  useTheStarterKit: 'Use the Starter Kit',
  playPitchValue: 'Keep your crew together between sessions.',
  playPitchLede:
    'A Campaign links everyone’s Pilots and Mechs, the Union Crawler and the Mediator’s plans, and says when the table next meets.',
  playPitchNote: 'Free with an account. No Pilot yet? Build one first.'
})
