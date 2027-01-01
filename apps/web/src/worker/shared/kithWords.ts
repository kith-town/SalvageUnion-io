/**
 * What a player reads when a Campaign's step is refused (docs/architecture/kith.md §11, §12), by
 * the kit's own code for why (`CampaignRefusal`). One left out is in the kit's words, as Kith.town
 * and the other game sites say it.
 */

import type { CampaignWords } from 'kithtown/kith/worker'

export const KITH_WORDS = {
  // Starting one.
  startAway:
    'Kith.town isn’t answering just now. Campaigns are kept there, so you can’t start one until it’s back. Try again soon.',
  linkFirst:
    'Campaigns are kept on Kith.town: reload this page, then link your account to start one.',
  noAccount:
    'You have no open Kith.town account, and Campaigns are kept there. Sign in at kith.town, then sign out here and in again to start one.',
  // Changing one.
  noName: 'A Campaign needs a name',
  missing: 'That Campaign could not be found, or you are not in it.',
  notGm: 'Only the Mediator can do that',
  gmStays: 'The Mediator cannot leave their own Campaign: hand it over or delete it instead',
  notIn: 'That user is not a member of this Campaign',
  unknownThere:
    'Kith.town doesn’t know them yet, so they can’t be handed this Campaign. Ask them to sign in to Kith.town first.',
  badInvite: 'That invite link is not valid',
  noInvite:
    'This Campaign isn’t taking new players on Kith.town, so it has no invite link just now.',
  gone: 'This Campaign isn’t linked to Kith.town any more. Reload the page and try again.',
  theirs:
    'Kith.town has somebody else running this Campaign, so its name and Mediator change there.',
  waitlisted:
    'The Campaign is full, so you’re on its waiting list on Kith.town. It shows here once you have a seat.',
  behind: 'Kith.town has you in this Campaign, but it isn’t here yet. Reload in a minute.',
  behindInvite:
    'The new link is made on Kith.town, but it isn’t here yet. Reload in a minute to copy it.',
  partWay:
    'Kith.town stopped answering part way: some Campaigns you run are handed on already, and your account is still here. Delete it again in a few minutes to finish.',
  // What Kith.town keeps of one.
  unreachable: 'Kith.town can’t be reached just now: try again in a moment.',
  notLinked: 'This Campaign is not linked to a Kith.town campaign.',
  notNext: 'That is not the Kith.town campaign’s next session.',
  unmet: 'Kith.town doesn’t have you in this Campaign yet: ask your Mediator for its invite.',
  badLine: 'Write something first, and keep it short.'
} as const satisfies CampaignWords
