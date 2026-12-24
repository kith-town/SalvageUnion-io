/** The words of apps/web/src/build/starterSet: the message catalogue (ADR-054). */

import { messages } from './define'

export const buildStarterSetCopy = messages({
  makeACopy: 'Make a copy',
  makeACopyOfName: 'Make a copy of {name}',
  copiedTo: 'Copied {name} to {label}.',
  copyUndone: '{name}: the copy is deleted again.',
  undo: 'Undo',
  pilotAndMech: '{name} and {mech}',
  yourTrainingBay: 'your Training Bay',
  signInToMakeA: 'Sign in to make a copy',
  starterKit: 'Starter Kit',
  thatIsntInTheStarter: 'That isn’t in the Starter Kit',
  noStarterSetBuildLives: 'No Starter Kit build lives at this address.',
  copyTheWholeCrewBody:
    'This puts all six Pilots, their Mechs and Crawler #430 ‘Tenacity’ in {label}, each a build of your own, crewed and docked as the Starter Set has them.',
  copyTheQuickstartCrewBody:
    'This puts all six Pilots and their Mechs in {label}, each a build of your own, every Pilot in their Mech as the Quickstart has them.',
  theCrewCouldNotBe: 'The crew could not be copied. Try again.',
  copiedBuildsTo: 'Copied {builds} builds to {label}.',
  // The Starter Kit, the builder that starts from a premade crew.
  kitStepCrew: 'Crew',
  kitStepWho: 'Who',
  kitStepWhere: 'Where',
  kitPickACrew: 'Pick a premade crew',
  kitPickWho: 'Take a Pilot, or the whole crew',
  kitPickWhere: 'Choose where they go',
  kitIntro:
    'Skip the building: take a Pilot and their Mech, or a whole crew, just as {publisher} published them. They become yours to play and change.',
  kitCrews: 'Premade crews',
  kitChoose1: 'Choose 1',
  kitFrom: 'From',
  kitPilots: 'Pilots',
  kitMechs: 'Mechs',
  kitCrawlers: 'Crawlers',
  kitCrawlerSp: 'Crawler SP',
  kitClass: 'Class',
  kitWholeCrew: 'The whole crew',
  kitReadFirst: 'Read the sheets first:',
  kitReadTheSheets: 'Sheets',
  kitNeedsACrew: 'Pick a crew to continue',
  kitNeedsWho: 'Pick a Pilot or the whole crew to continue',
  kitOffline: 'Reconnect to the internet to continue',
  kitPilotLands: 'This puts {name} and their Mech {mech} in {label}, as builds of your own.',
  kitOrACampaign:
    'Or start a new Campaign with this crew. Everyone in it arrives unassigned, and you hand them out from its Crew tab.',
  kitAddCrew: 'Add the crew',
  kitAddPilot: 'Add this Pilot',
  kitSignIn: 'Sign in to keep them. Your picks are waiting when you come back.',
  hp: 'HP',
  ap: 'AP',
  sp: 'SP',
  mech: 'Mech',
  staysAsPublished:
    'The {roster}’s {name} stays as {publisher} published it. Don’t want the copy later? Delete it like any other build.',
  notCopied: '{name} could not be copied. Try again.'
})
