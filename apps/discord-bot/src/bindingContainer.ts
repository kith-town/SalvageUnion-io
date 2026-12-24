/**
 * The `/su bind` and `/su unbind` replies, as Components V2 containers.
 *
 * Neither is an entity, so they author their own blocks: a headline saying
 * what is now true of the channel, and a line saying what that means for
 * its posts. Pure: a server result in, container data out.
 */

import { DISCORD_NEUTRAL_ACCENT } from 'salvageunion-reference'
import type { ContainerData } from './container'
import type { BindChannelResult, ChannelBindingSummary, UnbindChannelResult } from './play/types'

/** A channel as Discord renders a link to it. */
function channelMention(channelId: string): string {
  return `<#${channelId}>`
}

/** Whose a binding is: a Game's, or one person's from when solo play posted its rolls. */
function whose(binding: ChannelBindingSummary): string {
  return binding.gameId === null ? 'your solo play' : `**${binding.gameName ?? 'your Campaign'}**`
}

export function boundContainer(result: BindChannelResult): ContainerData {
  const { binding, previousChannelId } = result
  const lines = [
    'Dice rolled on its sheets post here. So does its news (damage, repairs, who joined or left, and the Stop Sign), unless Kith.town gave it a channel of its own.'
  ]
  if (previousChannelId !== null && previousChannelId !== binding.channelId) {
    lines.push(`-# Moved from ${channelMention(previousChannelId)}, which no longer receives them.`)
  }
  return {
    accent: DISCORD_NEUTRAL_ACCENT,
    blocks: [
      {
        kind: 'text',
        content: `## ${channelMention(binding.channelId)} is bound to ${whose(binding)}`
      },
      { kind: 'text', content: lines.join('\n') },
      { kind: 'text', content: '-# `/su unbind` here stops it.' }
    ]
  }
}

export function unboundContainer(result: UnbindChannelResult, channelId: string): ContainerData {
  if (result.unbound === null) {
    return {
      accent: DISCORD_NEUTRAL_ACCENT,
      blocks: [
        { kind: 'text', content: `## ${channelMention(channelId)} was not bound` },
        { kind: 'text', content: 'No Campaign posts here. `/su bind` binds it.' }
      ]
    }
  }
  return {
    accent: DISCORD_NEUTRAL_ACCENT,
    blocks: [
      {
        kind: 'text',
        content: `## ${channelMention(channelId)} is no longer bound to ${whose(result.unbound)}`
      },
      { kind: 'text', content: 'Nothing more posts here.' }
    ]
  }
}
