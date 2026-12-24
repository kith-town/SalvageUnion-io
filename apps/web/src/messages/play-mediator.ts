/** The words of apps/web/src/play/mediator: the message catalogue (ADR-054). */

import { messages } from './define'

export const mediatorCopy = messages({
  onTheField: 'On the field',
  drawFrom: 'Draw from',
  nameOptional: 'Name (optional)',
  pattern: '{name} pattern',
  savedPatterns: 'Saved patterns',
  fromTheBook: 'From the book',
  noPattern: 'No pattern',
  yours: 'Yours',
  nothingOfThisKind: 'Nothing of this kind matches. The counts above say where your search does.',
  noNpcsOfYourOwn:
    'You have designed no NPCs yet. Design one under NPCs & Encounters, on the Campaigns page.',
  itLeavesTheOppositionFor:
    'It leaves the Opposition for good, with its HP and its last Morale roll.',
  delete: 'Delete',
  name: 'Name',
  rename: 'Rename',
  withdraw: 'Withdraw',
  withdrawWhat: 'Withdraw: {what}',
  couldNotWithdraw: 'That proposal was not withdrawn. Try again.',
  playersSeeThisName: 'Players see this name when it goes Down, or when you show it to them.',
  proposalsAreOnTheirWay: 'Proposals are on their way.',
  proposals: 'Proposals',
  showMore: 'Show {proposalsPage} more',

  nameCannotBeBlank: 'A name cannot be blank.',
  deleteNpcTitle: 'Delete {name}?',
  renameNpcTitle: 'Rename {name}',
  thisNpc: 'this NPC',
  thatDidNotWork: 'That did not work. Try again.',
  noProposalsYet: 'No proposals yet. Pick a seat, then propose the change you think it needs.'
})
