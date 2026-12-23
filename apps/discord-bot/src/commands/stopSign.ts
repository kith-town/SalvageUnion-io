import type { SlashCommandSubcommandBuilder } from '@discordjs/builders'
import { MessageFlags } from 'discord-api-types/v10'
import type { ContainerData } from '../container'
import { v2Reply } from '../container'
import type { SiteResult } from '../play/types'
import { stopDownContainer, stopPickContainer, stopUpContainer } from '../stopSignContainer'
import type {
  CommandAutocompleteInteraction,
  CommandButtonInteraction,
  CommandExecuteInteraction
} from './interactions'
import { site } from './siteReply'

/**
 * `/su stop-sign`: show the Stop Sign (Core Book p.13) from Discord.
 *
 * The site shows it, as its own button does (`worker/botGateway.ts`), so it is
 * on every screen, runs through Kith.town and tells the Mediator alone who it
 * was. Typing the command is the asking once the button does: it goes up at
 * once. Every answer is ephemeral, and every one that can't say the sign is up
 * says to tell the table instead.
 */

type Answering = Pick<CommandExecuteInteraction, 'user' | 'deferReply' | 'editReply' | 'followUp'>

const TELL = 'Please tell the table yourself, out loud or here.'

/** Kith.town's bot honours the Campaign's Discord role; this one knows accounts here alone. */
const KITH_TOO =
  'If the Campaign is on Kith.town and you have its Discord role, `/stop-sign` from Kith.town’s bot works too.'

const UNLINKED =
  'This Discord account isn’t signed in on SalvageUnion.io, so the bot can’t tell which Campaign you’re in.'

/** Ask the site and answer, to whoever asked alone; `failed` words a refusal or an outage. */
async function answerPrivately<T>(
  interaction: Answering | CommandButtonInteraction,
  asked: () => Promise<SiteResult<T>>,
  render: (value: T) => ContainerData,
  failed: (result: Exclude<SiteResult<T>, { kind: 'ok' }>) => string
): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral })
  const result = await asked()
  if (result.kind !== 'ok') {
    await interaction.editReply({ content: failed(result) })
    return
  }
  // The placeholder first, then the card: see `respondWithSite`.
  await interaction.editReply({ content: 'Only you see this.' })
  await interaction.followUp(v2Reply(render(result.value), true))
}

/** Show it in `game`, or in the Game the channels are bound to, or the only one they are in. */
export function showStopSign(
  interaction: Answering | CommandButtonInteraction,
  {
    game,
    channelIds,
    inThread = false
  }: { game: string | null; channelIds: string[]; inThread?: boolean }
): Promise<void> {
  return answerPrivately(
    interaction,
    () =>
      site().showStop({
        discordId: interaction.user.id,
        channelIds,
        ...(inThread ? { inThread } : {}),
        ...(game === null ? {} : { game })
      }),
    value => (value.stop === 'up' ? stopUpContainer(value) : stopPickContainer(value.games)),
    result => {
      if (result.kind === 'unavailable') {
        return `**The Stop Sign may not be up.** ${result.message} ${TELL}`
      }
      const why = result.reason === 'unlinked' ? UNLINKED : result.message
      return `**The Stop Sign isn’t up.** ${why} ${TELL} ${KITH_TOO}`
    }
  )
}

/** Resume play: `payload` is the `lift` button's `<game id>|<when it went up>`. */
export function liftStopSign(
  interaction: CommandButtonInteraction,
  payload: string
): Promise<void> {
  const cut = payload.lastIndexOf('|')
  return answerPrivately(
    interaction,
    () =>
      site().liftStop({
        discordId: interaction.user.id,
        gameId: payload.slice(0, cut),
        shownAt: Number(payload.slice(cut + 1))
      }),
    stopDownContainer,
    result =>
      result.kind === 'unavailable'
        ? `**The Stop Sign may still be up.** ${result.message}`
        : `**You can’t resume play.** ${result.reason === 'unlinked' ? UNLINKED : result.message}`
  )
}

export const stopSignCommand = {
  subcommand(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
    return sub
      .setName('stop-sign')
      .setDescription('Pause the game, no reason needed. Only your Mediator learns it was you')
      .addStringOption(option =>
        option
          .setName('game')
          .setDescription('Which Campaign (default: this channel’s, or your only one)')
          .setRequired(false)
          .setAutocomplete(true)
      )
  },

  /** Every Game the caller is in, whatever their role. */
  async autocomplete(interaction: CommandAutocompleteInteraction): Promise<void> {
    const result = await site().gamesForAutocomplete(interaction.user.id)
    const focused = interaction.options.getFocused().toLowerCase()
    const games = result.kind === 'ok' ? result.value.games : []
    await interaction.respond(
      games
        .filter(game => game.name.toLowerCase().includes(focused))
        .slice(0, 25) // Discord's hard cap on choices.
        .map(game => ({ name: game.name.slice(0, 100), value: game.gameId }))
    )
  },

  execute(interaction: CommandExecuteInteraction): Promise<void> {
    return showStopSign(interaction, {
      game: interaction.options.getString('game')?.trim() || null,
      // `categoryId` is what the channel sits in: its category, or a thread's channel.
      channelIds: [interaction.channelId, interaction.categoryId].filter(id => id !== null),
      inThread: interaction.inThread
    })
  }
}
