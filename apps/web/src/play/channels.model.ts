/**
 * A Game's Discord channel as the screens read it (play.md §7), pure: its chip
 * on the landing (`channelBindings.mine`) and where its settings say its news
 * posts. A channel is named as it was when bound (`#salvage-run`); a binding
 * made before names were kept is named by whose it is.
 */

import { playCopy } from '../messages/play'

/** A bound channel as the web reads it (`channelBindings.current`, `.mine`). */
export type PlayBinding = {
  channelId: string
  /** The channel's name when bound (no `#`); null where it was never kept. */
  channelName: string | null
  boundAt: number
  /** The Game has none, and this is the reader's own, which none of its news posts to. */
  own?: true
}

/** What `channelBindings.mine` answers, as far as the landing reads it. */
export type MyChannels = {
  games: { gameId: string; gameName: string; mayBind: boolean; binding: PlayBinding | null }[]
}

/** A bound channel by its name, `#salvage-run`; null with no binding or no kept name. */
export function channelTag(binding: PlayBinding | null | undefined): string | null {
  return binding?.channelName ? `#${binding.channelName}` : null
}

/** Where a Game's news posts: "News posts to #salvage-run", or the Campaign's channel. */
export function postsToLabel(binding: PlayBinding): string {
  const tag = channelTag(binding)
  return tag === null ? playCopy('newsPostsToTheChannel') : playCopy('newsPostsTo', { tag })
}
