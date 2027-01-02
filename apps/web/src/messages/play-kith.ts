/** The words of apps/web/src/play/games/GameKith.tsx around the kit's Kith section (ADR-070). */

import { messages } from './define'

export const playKithCopy = messages({
  kith: 'Kith.town',
  notOnKith: 'This Campaign isn’t on Kith.town.',
  notOnKithPlayer: 'This Campaign isn’t on Kith.town. Ask your Mediator to link it.',
  linkToKith: 'Link to Kith.town',
  notLinked: 'That may not have been linked. Try again in a moment.',
  signInFirst: 'Sign in to Kith.town once, and this Campaign links itself.',
  hearingUnsaved: 'That could not be saved. Try again in a moment.',
  kithAway: 'Kith.town is down, so the schedule and recaps aren’t showing. Everything else works.',
  notShownMediator:
    'Kith.town doesn’t have you as this Campaign’s GM, so the schedule and recaps aren’t showing.',
  notShownPlayer: 'You may not have a seat on Kith.town. Ask your Mediator.',
  answerWanted: ', say if you can make the next session',
  answerDidNotLand: 'Your answer didn’t reach Kith.town. Try again.'
})
