/**
 * `/su sheet` must stay ephemeral, and must not advertise a public URL that
 * does not exist.
 *
 * These two are one rule seen from two sides. A public sheet is **opt-in and
 * off by default** (ADR-032), so almost every sheet the bot renders has no
 * shareable page behind it. Posting such a sheet into the channel would show
 * the table somebody's build while every link on it 404s, and it would do that
 * because a third party ran a command — reading is private, and publishing is
 * the owner's own deliberate act.
 *
 * The failure mode this guards is not exotic: "make /su sheet public so the
 * table can see it" is an obviously reasonable-sounding change, and it is one
 * line.
 */
import { describe, expect, test } from 'bun:test'
import { MessageFlags } from 'discord-api-types/v10'
import { commands } from '../commands/index'
import { setSiteClient } from '../commands/siteReply'
import { publicSheetUrl, sheetCard } from '../gameCards'
import type { SiteClient } from '../play/client'
import type { EntityBody, SheetResult } from '../play/types'
import { blockStarting, cardText, cardTexts } from './cardText'
import { fakeExecute } from './fakeInteraction'

/** The Training Bay's links, under the base; Play's are at the site's root. */
const WEB = 'https://salvageunion.io/build'

function sheetResult(overrides: Partial<SheetResult> = {}): SheetResult {
  return {
    table: 'pilots',
    id: 'cx1',
    appId: 'app1',
    publicRead: false,
    ownerName: 'alxjrvs',
    body: { callsign: 'Vex' } as EntityBody,
    ...overrides
  }
}

describe('publicSheetUrl', () => {
  test('is null for a sheet nobody has published', () => {
    // The common case, and the one that must not produce a link.
    expect(publicSheetUrl('pilots', 'app1', false)).toBeNull()
  })

  test('builds the /p route by app id once published', () => {
    expect(publicSheetUrl('pilots', 'app1', true)).toBe(`${WEB}/p/pilot/app1`)
    expect(publicSheetUrl('mechs', 'app1', true)).toBe(`${WEB}/p/mech/app1`)
    expect(publicSheetUrl('crawlers', 'app1', true)).toBe(`${WEB}/p/crawler/app1`)
    expect(
      publicSheetUrl('pilots', '0a1b2c3d-4e5f-4789-abcd-ef0123456789', true, 'Rook Vance')
    ).toBe(`${WEB}/p/pilot/rook-vance-0a1b2c3d4e5f`)
  })

  test('is null with no app id, even when published', () => {
    // The public route resolves by app id; a server-created entity nobody has
    // claimed has none, so there is nothing addressable to link.
    expect(publicSheetUrl('pilots', null, true)).toBeNull()
  })
})

describe('the Share field', () => {
  test('is absent from a private sheet', () => {
    const card = sheetCard(sheetResult({ publicRead: false }))
    expect(blockStarting(card, '**Share**')).toBeUndefined()
    // And nothing anywhere on the card points at the public route.
    expect(cardText(card)).not.toContain('/p/')
  })

  test('appears once the owner has published it', () => {
    const card = sheetCard(sheetResult({ publicRead: true }))
    expect(blockStarting(card, '**Share**')).toContain(`${WEB}/p/pilot/app1`)
  })

  test('sits above the collections, so trimming cannot eat it first', () => {
    // `enforceContainerLimits` sheds from the END. Appended, the Share field
    // would be the first thing dropped on a large sheet. The one link that
    // works without an account should not be the one that goes.
    const texts = cardTexts(sheetCard(sheetResult({ publicRead: true })))
    const shareAt = texts.findIndex(t => t.startsWith('**Share**'))
    const lastCollection = texts.reduce(
      (last, t, i) => (t.startsWith('**Inventory') || t.startsWith('**Abilities') ? i : last),
      -1
    )
    expect(shareAt).toBeGreaterThanOrEqual(0)
    expect(shareAt).toBeLessThan(lastCollection)
  })

  test('is absent when the server does not send the flag at all', () => {
    // An older deployment sends no `publicRead`. Absent must read as private,
    // never as published.
    const card = sheetCard({ ...sheetResult(), publicRead: undefined })
    expect(blockStarting(card, '**Share**')).toBeUndefined()
  })
})

describe('/su sheet visibility', () => {
  test('replies ephemerally and posts nothing to the channel', async () => {
    const restore = setSiteClient({
      sheet: async () => ({ kind: 'ok', value: sheetResult({ publicRead: false }) })
    } as unknown as SiteClient)

    try {
      const { interaction, edits, followUps, deferred } = fakeExecute({
        subcommand: 'sheet',
        strings: { entity: 'pilots:cx1' }
      })
      await commands.get('su')?.execute(interaction)

      // Deferred ephemerally — Discord fixes ephemerality at defer time, so
      // this is what actually decides who sees the reply.
      expect(deferred.ephemeral).toBe(true)
      // The sheet went to the asker...
      expect(followUps.length).toBeGreaterThan(0)
      expect(edits.length).toBeGreaterThan(0)
      // ...and NOT to the channel.
      //
      // A follow-up is not what makes a result PUBLIC: a container needs the
      // V2 flag and Discord will not toggle that onto a deferred placeholder,
      // so BOTH visibilities are follow-ups and the flag alone decides who
      // sees them.
      //
      // So the rule is asserted directly: every message this command emits
      // must carry Ephemeral.
      for (const followUp of followUps) {
        expect(Number(followUp.flags) & MessageFlags.Ephemeral).toBe(MessageFlags.Ephemeral)
      }
    } finally {
      restore()
    }
  })

  test('a PUBLISHED sheet is still ephemeral', async () => {
    // Having a public URL does not make the reply public. The owner chose to
    // publish a page; they did not choose to have it posted to this channel by
    // whoever ran the command.
    const restore = setSiteClient({
      sheet: async () => ({ kind: 'ok', value: sheetResult({ publicRead: true }) })
    } as unknown as SiteClient)

    try {
      const { interaction, followUps, deferred } = fakeExecute({
        subcommand: 'sheet',
        strings: { entity: 'pilots:cx1' }
      })
      await commands.get('su')?.execute(interaction)

      expect(deferred.ephemeral).toBe(true)
      // Same rule as above: published or not, nothing this command emits may
      // be visible to anyone but the asker.
      for (const followUp of followUps) {
        expect(Number(followUp.flags) & MessageFlags.Ephemeral).toBe(MessageFlags.Ephemeral)
      }
    } finally {
      restore()
    }
  })
})
