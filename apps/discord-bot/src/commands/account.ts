import type { SlashCommandSubcommandBuilder } from '@discordjs/builders'
import { PRODUCT } from 'game-domain/product'
import { gamesCard, meCard } from '../gameCards'
import type { CommandExecuteInteraction } from './interactions'
import { respondWithSite } from './siteReply'

/**
 * The two **personal** The app subcommands: `/su me` and `/su games`.
 *
 * Grouped in one module rather than two because they are one idea — "what
 * does the app know about *me*" — and each is a handful of lines. The
 * substantial commands (roll, lookup, sheet) keep their own files.
 *
 * Both are **ephemeral**: an account and a game list are personal, and neither
 * is something the table needs to see. Both work in any channel or a DM.
 */

export const meCommand = {
  subcommand(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
    return sub.setName('me').setDescription(`Your ${PRODUCT.wordmark} account and Campaigns`)
  },

  async execute(interaction: CommandExecuteInteraction): Promise<void> {
    await respondWithSite(interaction, {
      call: client => client.me(interaction.user.id),
      render: value => meCard(value)
    })
  }
}

export const gamesCommand = {
  subcommand(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
    return sub.setName('games').setDescription('Every Campaign you belong to')
  },

  async execute(interaction: CommandExecuteInteraction): Promise<void> {
    await respondWithSite(interaction, {
      call: client => client.games(interaction.user.id),
      render: value => gamesCard(value.games)
    })
  }
}
