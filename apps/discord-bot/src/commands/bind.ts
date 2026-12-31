import type { SlashCommandSubcommandBuilder } from '@discordjs/builders'
import { MessageFlags } from 'discord-api-types/v10'
import { boundContainer, unboundContainer } from '../bindingContainer'
import type { GamesResult, SiteResult } from '../play/types'
import type { CommandAutocompleteInteraction, CommandExecuteInteraction } from './interactions'
import { respondWithSite, site } from './siteReply'

/**
 * `/su bind` and `/su unbind`: which channel a Campaign's dice rolls post to.
 *
 * `/su bind game:<Game>` binds the channel it runs in (its id, and its name
 * so the site can show `#salvage-run`), and the category it sits in, to one of
 * your Games (its Mediator only, ADR-068 §6): dice rolled on its sheets post to this channel, and its news
 * where Kith.town gave it no channel of its own.
 * A Game has one such channel, so binding again moves it; a channel may have more than one Game, and
 * `/su unbind game:<Game>` says which. `/su unbind`
 * releases it for the Game's Mediator, or anyone with Manage Channels there; a
 * channel bound to one person before then, for its own binder too.
 * The site decides who may do what (`worker/shared/channelBindings.ts`) from
 * the permission the bot reads off the interaction; the bot only says what the
 * site decided.
 *
 * Both replies are ephemeral, like every app reply that is about a person's
 * standing (`siteReply.ts`): a refusal names a role, and the confirmation
 * is for whoever ran it.
 */

/** Said when Discord sent no channel to bind, which a slash command in a channel always has. */
const NO_CHANNEL = 'Run this in the channel you want the Campaign’s dice rolls posted to.'

/** Said where no Campaign was named, which Discord asks for before it sends the command. */
export const NO_GAME = 'Choose the Campaign whose dice rolls post here.'

/** Said where only the caller installed the app: the bot could never post there. */
export const NO_BOT_HERE =
  'The SalvageUnion.io bot isn’t in this server, so it can’t post here. Add it to the server first.'

/** Said where the bot is in the server but its permissions stop it posting in the channel. */
export const BOT_CANNOT_POST =
  'The SalvageUnion.io bot can’t post in this channel. Give it View Channel and Send Messages here, then bind it again.'

/**
 * The Games the caller may bind: those they mediate or organise. Every
 * failure is an empty list, as in `/su sheet`: an autocomplete cannot
 * explain itself.
 */
async function mediated(interaction: CommandAutocompleteInteraction): Promise<void> {
  const result = await site().gamesForAutocomplete(interaction.user.id)
  await offer(interaction, result, game => game.mediator)
}

/** The Games in this channel the caller may unbind, a moderator's not their own among them. */
async function boundHere(interaction: CommandAutocompleteInteraction): Promise<void> {
  const { user, channelId, manageChannels } = interaction
  if (channelId === null) {
    await interaction.respond([])
    return
  }
  const result = await site().unbindableForAutocomplete(user.id, channelId, manageChannels)
  await offer(interaction, result, () => true)
}

async function offer(
  interaction: CommandAutocompleteInteraction,
  result: SiteResult<GamesResult>,
  offered: (game: GamesResult['games'][number]) => boolean
): Promise<void> {
  if (result.kind !== 'ok') {
    await interaction.respond([])
    return
  }
  const focused = interaction.options.getFocused().toLowerCase()
  const choices = result.value.games
    .filter(offered)
    .filter(game => game.name.toLowerCase().includes(focused))
    .slice(0, 25) // Discord's hard cap on choices.
    .map(game => ({ name: game.name.slice(0, 100), value: game.gameId }))
  await interaction.respond(choices)
}

export const bindCommand = {
  subcommand(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
    return sub
      .setName('bind')
      .setDescription('Post a Campaign’s dice rolls to this channel')
      .addStringOption(option =>
        option
          .setName('game')
          .setDescription('A Campaign you mediate')
          .setRequired(true)
          .setAutocomplete(true)
      )
  },

  autocomplete: mediated,

  async execute(interaction: CommandExecuteInteraction): Promise<void> {
    const channelId = interaction.channelId
    if (channelId === null) {
      await interaction.reply({ content: NO_CHANNEL, flags: MessageFlags.Ephemeral })
      return
    }
    if (!interaction.botPresent) {
      await interaction.reply({ content: NO_BOT_HERE, flags: MessageFlags.Ephemeral })
      return
    }
    if (interaction.botMayPost === false) {
      await interaction.reply({ content: BOT_CANNOT_POST, flags: MessageFlags.Ephemeral })
      return
    }
    const game = interaction.options.getString('game')?.trim() || null
    if (game === null) {
      await interaction.reply({ content: NO_GAME, flags: MessageFlags.Ephemeral })
      return
    }
    await respondWithSite(interaction, {
      call: client =>
        client.bindChannel(
          interaction.user.id,
          channelId,
          game,
          interaction.channelName,
          interaction.manageChannels,
          { categoryId: interaction.categoryId, guildId: interaction.guildId }
        ),
      render: value => boundContainer(value)
    })
  }
}

export const unbindCommand = {
  subcommand(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
    return sub
      .setName('unbind')
      .setDescription('Stop posting a Campaign’s dice rolls to this channel')
      .addStringOption(option =>
        option
          .setName('game')
          .setDescription('Which Campaign, if this channel has more than one')
          .setRequired(false)
          .setAutocomplete(true)
      )
  },

  autocomplete: boundHere,

  async execute(interaction: CommandExecuteInteraction): Promise<void> {
    const channelId = interaction.channelId
    if (channelId === null) {
      await interaction.reply({ content: NO_CHANNEL, flags: MessageFlags.Ephemeral })
      return
    }
    await respondWithSite(interaction, {
      call: client =>
        client.unbindChannel(
          interaction.user.id,
          channelId,
          interaction.manageChannels,
          interaction.options.getString('game')
        ),
      render: value => unboundContainer(value, channelId)
    })
  }
}
