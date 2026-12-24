/** The words of apps/web/src/build/games: the message catalogue (ADR-054). */

import { messages } from './define'

export const buildGamesCopy = messages({
  newGame: 'New Campaign',
  newGameName: 'New Campaign name',
  unionCrawler430: 'Union Crawler #430',
  create: 'Create',
  cancel: 'Cancel',
  gameName: 'Campaign name',
  pickedOnKith: 'This Campaign goes with {name} on Kith.town, so it keeps that name.',
  kithSite: 'SalvageUnion.io',
  kithSiteKeeps:
    'Your account, your Pilots, Mechs and Crawlers, and everything that happens in play.',
  kithCharactersReturn: 'Pilots and Mechs go back to each owner’s Builder',
  startNotAsked: 'Could not check with Kith.town. Try again.',
  newGame2: '+ New Campaign',
  youMediate: 'You run it as its Mediator. Kith.town keeps its name, players and schedule.',
  gameNotCreated: 'That Campaign could not be created. Try again.'
})
