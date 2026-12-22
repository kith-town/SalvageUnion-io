/** The words of apps/web/src/activity, the Discord Activity: the message catalogue (ADR-054). */

import { messages } from './define'

export const activityCopy = messages({
  site: 'SalvageUnion.io',
  signingIn: 'Signing you in with Discord…',
  unset: 'Sign-in is not set up on this site.',
  refused: 'Discord would not sign you in. Try again.',
  wentWrong: 'Something went wrong.',
  atTheTable: 'At the table',
  back: 'Back',
  games: 'Campaigns',
  thisGame: 'This Campaign',
  manageOnWeb: 'Manage on the web',
  noGames: 'You are in no Campaign yet. Make one, or join with an invite, on the web.',
  notInGame: 'You are not in this Campaign.',
  here: 'Here',
  nothingHere: 'No Campaign is played here yet. Ask your Mediator to run one here, or play solo.',
  runHere: 'Run {name} here',
  runHereNote: 'Opens it for everyone who launches the Activity in this channel’s category.',
  bindDidNotLand: 'That Campaign could not be run here. Try again.'
})
