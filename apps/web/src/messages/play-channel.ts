/** The words of binding a Game's Discord channel on the site (`play/games/GameChannelPicker.tsx`). */

import { messages } from './define'

export const channelPickCopy = messages({
  orPickOneHere:
    'Or pick one here: any text channel you can see, in a server the bot is in. Its category comes with it.',
  yourChannels: 'your channels',
  noChannelToPick:
    'No channel to pick: the bot shares no server with you yet, or Discord did not answer. Add the bot if it is not there, then look again.',
  channelsDidNotLoad: 'Your channels did not load.',
  lookAgain: 'Look again',
  pickAChannel: 'Pick a channel',
  bindThisChannel: 'Bind',
  bindPickedDidNotLand: 'That channel could not be bound. Try again.'
})
