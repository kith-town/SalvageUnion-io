/**
 * The Stop Sign's post: what a Game's bound channel reads when someone at the
 * table shows the Stop Sign on the site (`src/worker/relay.ts#handlePostStop`).
 *
 * The family's stop-sign words (`kithtown/bot/stop-sign`), the same as Kith
 * posts for a table it runs, set in this bot's container: who showed it is
 * never said, as the site does not say it either, and no reason is asked for
 * (Core Book p.13). Then `/su stop-sign`'s own answers, which only whoever
 * showed it reads. Pure.
 */

import { stopSignWords } from 'kithtown/bot/stop-sign'
import { DISCORD_NEUTRAL_ACCENT } from 'salvageunion-reference'
import type { ButtonSpec, ContainerData } from './container'
import { V2_LIMIT } from './container'
import { makeCustomId } from './customId'
import type { GameSummary, LiftStopResult, ShowStopResult } from './play/types'

export function stopSignContainer(): ContainerData {
  const words = stopSignWords()
  return {
    accent: DISCORD_NEUTRAL_ACCENT,
    blocks: [
      { kind: 'text', content: `## ${words.title}` },
      { kind: 'text', content: words.body },
      { kind: 'text', content: `-# ${words.note}` }
    ]
  }
}

/** The Stop Sign is up: who learns whose it was, where it shows, and the way back. */
export function stopUpContainer({
  game,
  shownAt,
  mayLift
}: Extract<ShowStopResult, { stop: 'up' }>): ContainerData {
  const lift = shownAt === null ? null : makeCustomId('lift', `${game.gameId}|${shownAt}`)
  const who = game.mediator
    ? 'It doesn’t say who showed it. If your Campaign has another Mediator on Kith.town, only they are told.'
    : 'Only your Mediator is told it was you, and nobody will ask you why.'
  return {
    accent: DISCORD_NEUTRAL_ACCENT,
    blocks: [
      { kind: 'text', content: `## The Stop Sign is up for ${game.name}` },
      {
        kind: 'text',
        content: `${who}\nEvery open page of the Campaign shows it, and its Discord channel is told if it has one. If you see no alert there, please tell the table yourself.`
      },
      ...(mayLift && lift !== null
        ? [
            {
              kind: 'buttons' as const,
              buttons: [{ kind: 'action' as const, customId: lift, label: 'Resume play' }]
            }
          ]
        : [{ kind: 'text' as const, content: '-# Your Mediator resumes play.' }])
    ]
  }
}

/** Nothing is up yet: one press more says which Game. */
export function stopPickContainer(games: GameSummary[]): ContainerData {
  const buttons = games.flatMap(({ gameId, name }): ButtonSpec[] => {
    const customId = makeCustomId('stop', gameId)
    return customId === null ? [] : [{ kind: 'action', customId, label: name.slice(0, 80) }]
  })
  const rows = Math.min(5, Math.ceil(buttons.length / V2_LIMIT.rowButtons))
  return {
    accent: DISCORD_NEUTRAL_ACCENT,
    blocks: [
      { kind: 'text', content: '## Which game do you want to pause?' },
      { kind: 'text', content: 'The Stop Sign isn’t up yet.' },
      ...Array.from({ length: rows }, (_, row) => ({
        kind: 'buttons' as const,
        buttons: buttons.slice(row * V2_LIMIT.rowButtons, (row + 1) * V2_LIMIT.rowButtons)
      })),
      ...(buttons.length > rows * V2_LIMIT.rowButtons
        ? [{ kind: 'text' as const, content: '-# Not here? `/su stop-sign` lists every one.' }]
        : [])
    ]
  }
}

export function stopDownContainer({ stop }: LiftStopResult): ContainerData {
  return {
    accent: DISCORD_NEUTRAL_ACCENT,
    blocks:
      stop === 'down'
        ? [
            { kind: 'text', content: '## The Stop Sign is down' },
            { kind: 'text', content: 'Play on when everyone’s ready.' }
          ]
        : [
            { kind: 'text', content: '## That pause is already over' },
            {
              kind: 'text',
              content: 'If the Stop Sign has gone up again since, that one is still up.'
            }
          ]
  }
}
