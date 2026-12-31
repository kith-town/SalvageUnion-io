/**
 * /su — the bot's single top-level command; everything else is a subcommand.
 *
 * Namespacing fixes the collision problem for good: every dice bot on a
 * server registers /roll, so ours competed in the command picker on avatar
 * alone. Typing /su filters the picker to this bot, and every future
 * subcommand (encounter cards, …) lands collision-proof
 * with zero naming deliberation.
 *
 * The subcommand option shapes live with their handlers (roll.ts,
 * lookup.ts); this module only composes the builder and dispatches on
 * `getSubcommand()`. Handlers read their options identically under a
 * subcommand.
 */

import { SlashCommandBuilder } from '@discordjs/builders'
import { INSTALLS, REACH } from '../reach'
import { gamesCommand, meCommand } from './account'
import { bindCommand, unbindCommand } from './bind'
import { feedbackCommand } from './feedback'
import type { CommandAutocompleteInteraction, CommandExecuteInteraction } from './interactions'
import { lookupCommand } from './lookup'
import { rollCommand } from './roll'
import { sheetCommand } from './sheet'
import { stopSignCommand } from './stopSign'

export const suCommand = {
  data: new SlashCommandBuilder()
    .setName('su')
    .setDescription('Salvage Union reference tools')
    .setIntegrationTypes(INSTALLS)
    .setContexts(REACH)
    .addSubcommand(sub => rollCommand.subcommand(sub))
    .addSubcommand(sub => lookupCommand.subcommand(sub))
    // The app (ADR-030). Always registered, never conditional
    // on configuration: a command that vanishes depending on how the bot was
    // deployed is harder to explain than one that answers that app
    // is unavailable or not configured for this bot.
    .addSubcommand(sub => meCommand.subcommand(sub))
    .addSubcommand(sub => gamesCommand.subcommand(sub))
    .addSubcommand(sub => sheetCommand.subcommand(sub))
    // Which channel a Game's dice rolls post to.
    .addSubcommand(sub => bindCommand.subcommand(sub))
    .addSubcommand(sub => unbindCommand.subcommand(sub))
    // The Stop Sign, from Discord.
    .addSubcommand(sub => stopSignCommand.subcommand(sub))
    // Suggest or report, emailed to us (ADR-057).
    .addSubcommand(sub => feedbackCommand.subcommand(sub)),

  async execute(interaction: CommandExecuteInteraction): Promise<void> {
    switch (interaction.options.getSubcommand()) {
      case 'roll':
        return rollCommand.execute(interaction)
      case 'lookup':
        return lookupCommand.execute(interaction)
      case 'me':
        return meCommand.execute(interaction)
      case 'games':
        return gamesCommand.execute(interaction)
      case 'sheet':
        return sheetCommand.execute(interaction)
      case 'bind':
        return bindCommand.execute(interaction)
      case 'unbind':
        return unbindCommand.execute(interaction)
      case 'stop-sign':
        return stopSignCommand.execute(interaction)
      case 'feedback':
        return feedbackCommand.execute(interaction)
      default:
        // Unreachable while the builder above and this switch agree; loud
        // beats silent if they ever drift.
        throw new Error(`Unknown /su subcommand: ${interaction.options.getSubcommand()}`)
    }
  },

  async autocomplete(interaction: CommandAutocompleteInteraction): Promise<void> {
    switch (interaction.options.getSubcommand()) {
      case 'roll':
        return rollCommand.autocomplete(interaction)
      case 'lookup':
        return lookupCommand.autocomplete(interaction)
      case 'sheet':
        return sheetCommand.autocomplete(interaction)
      case 'bind':
        return bindCommand.autocomplete(interaction)
      case 'unbind':
        return unbindCommand.autocomplete(interaction)
      case 'stop-sign':
        return stopSignCommand.autocomplete(interaction)
      default:
        await interaction.respond([])
    }
  }
}
