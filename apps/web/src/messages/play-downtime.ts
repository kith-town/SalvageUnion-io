/** The words of Play's Downtime steps and crafting (ADR-054), apart from play.ts to keep it within the file-size limit. */

import { messages } from './define'

export const playDowntimeCopy = messages({
  uncrafted: 'Took back {name}: its Scrap is in the pool again.',
  shortOfScrap: 'Short {short} Tech {tl}+',
  researchEngineer: 'Research Engineer'
})
