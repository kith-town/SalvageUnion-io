/** The words of binding a Game's Discord channel on the site (`play/games/GameChannelPicker.tsx`). */

import { messages } from './define'

export const channelPickCopy = messages({
  orPickOneHere:
    'Or pick one here: any text channel that you and the bot can both post in. Its category comes with it.',
  yourChannels: 'your channels',
  noChannelToPick:
    'No channel to pick. The bot has to be in a server with you, and you both have to be able to post in the channel. Look again once that is so.',
  discordDidNotAnswer: 'Discord did not answer. Look again in a moment.',
  someServersMissing: 'Discord did not answer for every server, so some may be missing.',
  channelsDidNotLoad: 'Your channels did not load.',
  lookAgain: 'Look again',
  pickAChannel: 'Pick a channel',
  bindThisChannel: 'Bind',
  bindPickedDidNotLand: 'That channel could not be bound. Try again.'
})
