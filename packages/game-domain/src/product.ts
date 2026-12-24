/**
 * The product's names, spelled once. Every surface that names the tools — the
 * app's titles and copy, the OG cards, the front door and the Discord bot's
 * replies — imports these rather than typing its own spelling, so a name
 * cannot drift between screens again.
 *
 * The site has three areas, the header's nouns (ADR-066), read as
 * Reference, Builder and Campaigns. Two of them carry a name on their pages:
 *
 * - `build` — the Builder: everything you own, built and kept, each
 *   unit on one page whose modes are Read | Edit | Play.
 * - `play` — Campaigns: the tables you run or sit at, their crews and invites.
 *
 * The names are plain on purpose (Jrvs 2026-12-24): never a flavorful one from
 * the book. The whole app has no name of its own: copy
 * says "the app", or the site's `wordmark` where a proper noun is needed (the
 * account is a salvageunion.io account).
 *
 * - `descriptor` — what Build is, said plainly, wherever its name is
 *   introduced (the front door's eyebrow); `playDescriptor` the same for
 *   Campaigns (the Campaigns hub's eyebrow).
 * - `tagline` — the old name's banner line, kept as the legacy tagline, and
 *   `taglineBy`, who it is quoted from.
 * - `wordmark` — the site's own name, as the reference OG card draws it.
 *
 * Dependency-free on purpose: the Discord bot Worker and the site Worker import it as
 * `game-domain/product` without pulling in React, and the UI library's OG
 * card draws it too.
 */
export const PRODUCT = {
  build: 'Builder',
  play: 'Campaigns',
  descriptor: 'The Salvage Union Character Builder',
  playDescriptor: 'The Salvage Union Table Manager',
  tagline: 'You’re in The Union now!',
  taglineBy: 'Lester “Stumpy” Owens',
  wordmark: 'SalvageUnion.io'
} as const
