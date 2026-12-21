import { ApplicationIntegrationType, InteractionContextType } from 'discord-api-types/v10'

/**
 * Where the bot's commands exist: added to a server, or by one person to their
 * own apps (then usable in any server, their DMs and group DMs, the bot or not).
 * The portal's Installation page must tick both, or registering is refused.
 */
export const INSTALLS = [
  ApplicationIntegrationType.GuildInstall,
  ApplicationIntegrationType.UserInstall
]

export const REACH = [
  InteractionContextType.Guild,
  InteractionContextType.BotDM,
  InteractionContextType.PrivateChannel
]
