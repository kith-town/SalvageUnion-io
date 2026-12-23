/** The words of apps/web/src/play/games/GameKith.tsx around the kit's Kith section (ADR-070). */

import { messages } from './define'

export const playKithCopy = messages({
  kith: 'Kith.town',
  poweredByKith: 'Powered by Kith.town',
  notOnKithYet:
    'This Campaign isn’t on Kith.town yet, so its schedule and recaps don’t show here. A new one takes a moment to be added, or until its Mediator first signs in at kith.town.',
  kithAway:
    'Kith.town isn’t answering just now, so this Campaign’s schedule and recaps don’t show here. The Campaign plays on without it.',
  notShownMediator:
    'Kith.town isn’t showing you this Campaign as its GM, so its schedule and recaps don’t show here. The Campaign plays on without it.',
  notShownPlayer:
    'Kith.town isn’t showing you this Campaign, so you may not have a seat there. Ask your Mediator. The Campaign plays on without it.',
  playsOn: 'The Campaign here plays on without it.',
  answerWanted: ', the next session wants your answer',
  hide: 'Hide the Kith.town section',
  show: 'Show the Kith.town section',
  hiddenKith:
    'You hid the Kith.town section, for everyone in this Campaign. Kith.town still keeps its schedule and recaps.',
  offKith: 'Its Mediator took this Campaign off Kith.town. It plays on here alone.',
  hideDidNotLand: 'That did not save. Try again.',
  answerDidNotLand: 'Your answer did not reach Kith.town. Try again.'
})
