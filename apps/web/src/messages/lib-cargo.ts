/** The words of apps/web/src/lib/cargo: the message catalogue (ADR-054). */

import { messages } from './define'

export const libCargoCopy = messages({
  lotNotInMechHold: 'Cargo lot "{id}" is not in the Mech hold.',
  lotNotInStorageBay: 'That cargo isn’t in the Storage Bay.',
  cannotBreakDown: '{name} has no Tech Level, so you can’t break it down.',
  scrapAlreadySpent: 'You’ve already spent the Scrap from {name}.',
  lotNotInCrawlerHold: 'That cargo isn’t on the crawler.',
  mechHoldHasNoFreeSlots: 'The Mech hold has no free cargo slots.',
  needsSlots: '"{name}" needs {units} slots but only {free} are free.',
  needsSlotsPerUnit: '"{name}" needs {per} slots per unit but only {free} are free.',
  notAScrapTechLevel: '"{tl}" is not a scrap Tech Level (1–6).',
  noMechToFitTo: 'No Mech is assigned, so there is nothing to fit it to.',
  partIsGone: 'That part is no longer there.',
  partIsBack: '{name} is back in the hold already.',
  partIsMounted: '{name} is back on the Mech already.',
  damagedCannotBeFitted: 'Repair {name} first.',
  nothingToWithdraw: 'Nothing to withdraw.',
  scrapBucketIsEmpty: 'The Tech {tl} scrap bucket is empty.',
  mediatorKeepsTheCrawler: 'Only the Mediator can change the crawler.',
  changeNotSaved: 'That change could not be saved. Try again.',
  sheetIsReadOnly: 'This sheet is read-only.',
  noMechToTransfer: 'No Mech assigned.',
  noCrawlerToTransfer: 'No crawler assigned.',
  noMechToStoreCargoIn: 'No Mech assigned.',
  noCrawlerToStoreCargoIn: 'No crawler assigned.',
  companionIsGone: 'That companion is gone. Its cargo didn’t move.'
})
