/**
 * The table's events, as the Game's bound channel reads them (the kit relay's
 * `events`, `src/worker/relay.ts`): what members did in the app, one quiet
 * line each, a burst as one message with no heading. The lines arrive printed
 * by the kit (`eventLines`: one line each, Markdown escaped, capped, "and N
 * more"); the transport pings nobody with them. In a channel Games share, the Game's name
 * comes first. Pure.
 */

import { DISCORD_NEUTRAL_ACCENT, escapeMarkdown } from 'salvageunion-reference'
import type { ContainerData } from './container'

export function tableEventsContainer(printed: readonly string[], game?: string): ContainerData {
  const lines = [...(game === undefined ? [] : [`**${escapeMarkdown(game)}**`]), ...printed]
  return {
    accent: DISCORD_NEUTRAL_ACCENT,
    blocks: [{ kind: 'text', content: lines.map(line => `-# ${line}`).join('\n') }]
  }
}
