/** The words of the Change Log for what a sheet keeps as a record: Scrap, bays, parts' conditions and uses. */

import { messages } from './define'

export const buildLogCopy = messages({
  techScrap: 'Tech {tl} Scrap',
  bio: 'Bio-Salvage',
  chimerium: 'Chimerium',
  inertNanites: 'Inert Meld Nanites',
  activeNanites: 'Active Meld Nanites',
  intact: 'Intact',
  damaged: 'Damaged',
  destroyed: 'Destroyed',
  uses: '{name} Uses left',
  allUses: 'all',
  used: 'Used',
  unused: 'Not used',
  crewOf: '{bay} crew',
  crewHp: '{bay} crew HP',
  typeNpc: 'Crawler NPC',
  none: 'None',
  added: 'Added {names}',
  removed: 'Removed {names}',
  detailsChanged: '{name}: details changed',
  changed: '{label} changed'
})
