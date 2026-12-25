/** The words of binding a Game's Discord channel on the site (`play/games/GameChannelPicker.tsx`). */

import { messages } from './define'

export const channelPickCopy = messages({
  orPickOneHere: 'Or pick one here. You and the bot both need to be able to post in it.',
  yourChannels: 'your channels',
  noChannelToPick:
    'No channels. You and the bot need to be in the same server, and both able to post.',
  discordDidNotAnswer: 'Discord isn’t answering. Try again in a moment.',
  someServersMissing: 'Discord didn’t answer for every server, so some may be missing.',
  channelsDidNotLoad: 'Your channels did not load.',
  lookAgain: 'Look again',
  pickAChannel: 'Pick a channel',
  bindThisChannel: 'Bind',
  bindPickedDidNotLand: 'That channel could not be bound. Try again.'
})
