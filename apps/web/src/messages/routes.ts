/** The words of apps/web/src/routes: the message catalogue (ADR-054). */

import { messages } from './define'

/** The routes' page titles, the part before the area and site names (`pageTitle`, `areaTitle`). */
export const routesCopy = messages({
  metrics: 'Metrics',
  signIn: 'Sign in',
  signOut: 'Sign out',
  yourAccount: 'Your account',
  suggestOrReport: 'Suggest or report',
  linkPreview: 'Link preview',
  sharedSheet: 'Shared sheet',
  pattern: 'Pattern',
  retiredLink: 'Retired link',
  encounter: 'Encounter',
  npc: 'NPC',
  designAnNpc: 'Design an NPC',
  editDesign: 'Redesign',
  /** The area an NPC's and an encounter's pages are titled with (ADR-067 §5). */
  mediatorsKit: 'NPCs & Encounters',
  newPilot: 'New Pilot',
  newMech: 'New Mech',
  newCrawler: 'New Crawler',
  game: 'Campaign',
  prep: 'Prep',
  joinAGame: 'Join a Campaign'
})
