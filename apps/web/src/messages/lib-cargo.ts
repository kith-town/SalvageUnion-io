/** The words of apps/web/src/lib/cargo: the message catalogue (ADR-054). */

import { messages } from './define'

export const libCargoCopy = messages({
  lotNotInMechHold: 'Cargo lot "{id}" is not in the Mech hold.',
  lotNotInStorageBay: 'Cargo lot "{id}" is not in the crawler Storage Bay.',
  cannotBreakDown: '{name} is not a part of a known Tech Level, so it cannot be broken down.',
  scrapAlreadySpent: 'The Scrap from {name} has been spent, so it cannot be put back together.',
  lotNotInCrawlerHold: 'Cargo lot "{id}" is not in the crawler hold.',
  mechHoldHasNoFreeSlots: 'The Mech hold has no free cargo slots.',
  needsSlots: '"{name}" needs {units} slots but only {free} are free.',
  needsSlotsPerUnit: '"{name}" needs {per} slots per unit but only {free} are free.',
  notAScrapTechLevel: '"{tl}" is not a scrap Tech Level (1–6).',
  noMechToFitTo: 'No Mech is assigned, so there is nothing to fit it to.',
  partIsGone: 'That part is no longer there.',
  partIsBack: '{name} is back in the hold already.',
  partIsMounted: '{name} is back on the Mech already.',
  damagedCannotBeFitted: '{name} cannot be fitted until it is repaired.',
  nothingToWithdraw: 'Nothing to withdraw.',
  scrapBucketIsEmpty: 'The Tech {tl} scrap bucket is empty.',
  mediatorKeepsTheCrawler: 'The Mediator keeps the crawler. Ask at the table.',
  changeNotSaved: 'That change could not be saved. Try again.',
  sheetIsReadOnly: 'This sheet is read-only.',
  noMechToTransfer: 'No Mech is assigned — nothing to transfer to or from.',
  noCrawlerToTransfer: 'No crawler is assigned — nothing to transfer to or from.',
  noMechToStoreCargoIn: 'No Mech is assigned — nothing to store cargo in.',
  noCrawlerToStoreCargoIn: 'No crawler is assigned — nothing to store cargo in.',
  companionIsGone: 'That companion is no longer here, so its cargo was left as it is.'
})
