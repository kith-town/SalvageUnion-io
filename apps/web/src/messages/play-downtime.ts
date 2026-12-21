/** The words of Play's Downtime steps and crafting (ADR-054), apart from play.ts to keep it within the file-size limit. */

import { messages } from './define'

export const playDowntimeCopy = messages({
  nothingToTally: 'You carry no Scrap home: nothing to tally.',
  applyAndGoOn: 'Apply and go on',
  skipThisStep: 'Skip this step',
  skipStepN: 'Skip step {n}',
  stepApplied: 'Applied: {step}',
  stepUndone: 'Undid: {step}',
  uncrafted: 'Took back {name}: its Scrap is in the pool again.',
  scrapPool: 'Scrap Pool',
  scrapPoolNone: 'No Scrap',
  shortOfScrap: 'Short {short} T{tl}+',
  closeCraftTrade: 'Close',
  scrapMoved: 'Scrap moved',
  intoScrapPool: 'Into {crawler}’s Scrap Pool',
  tradeNeedsACrawler:
    'Trading is done at a Union Crawler’s Trading Bay: it rolls what is for sale each Downtime and trades your Scrap. You have no Crawler yet.'
})
