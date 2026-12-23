/** The words of apps/web/src/build/games: the message catalogue (ADR-054). */

import { messages } from './define'

export const buildGamesCopy = messages({
  newGame: 'New Campaign',
  startAGame: 'Start a Campaign',
  newGameName: 'New Campaign name',
  unionCrawler430: 'Union Crawler #430',
  create: 'Create',
  fromATemplate: 'From a template',
  startThisGame: 'Start this Campaign',
  gameName: 'Campaign name',
  templateNamedAs: 'Named {name} unless you name it above.',
  comesWithCrawler: 'Your crawler: {crawler}',
  keptOnKith: 'Kith.town keeps this Campaign’s name, players and schedule. You run it from here.',
  pickedOnKith: 'This Campaign goes with {name} on Kith.town, so it keeps that name.',
  kithSite: 'SalvageUnion.io',
  kithSiteKeeps:
    'Your account, your Pilots, Mechs and Crawlers, and everything that happens in play.',
  kithCharactersReturn: 'Pilots and Mechs go back to each owner’s Training Bay',
  startNotAsked: 'Could not check with Kith.town. Try again.',
  joiningAFriendsGameOpen: 'Joining a friend’s Campaign? Open the invite link they sent you.',
  newGame2: '+ New Campaign',
  youMediate:
    'You will be this Campaign’s Mediator: you run the table, invite people and keep the Campaign. You can hand it over to someone else on the Campaign’s page.',
  gameNotCreated: 'That Campaign could not be created. Try again.'
})
