/** The words of crafting (ADR-054) and of the Downtime checklist, apart from play.ts to keep it within the file-size limit. */

import { messages } from './define'

export const playDowntimeCopy = messages({
  uncrafted: 'Took back {name}: its Scrap is in the pool again.',
  shortOfScrap: 'Short {short} Tech {tl}+',
  researchEngineer: 'Research Engineer',
  downtime: 'Downtime',
  start: 'Start Downtime',
  end: 'End Downtime',
  endTitle: 'End Downtime?',
  endBody: 'This clears everyone’s checklist.',
  ending: 'Ending…',
  pilotsDone: 'Done',
  steps: 'Steps',
  guide: 'Guide',
  crew: 'The crew',
  pilots: 'Pilots',
  left: 'Left: {steps}',
  couldNotStart: 'Could not start Downtime.',
  couldNotEnd: 'Could not end Downtime.',
  couldNotTick: 'Could not save that step.'
})
