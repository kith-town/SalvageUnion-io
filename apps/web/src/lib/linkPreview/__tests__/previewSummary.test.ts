import { describe, expect, test } from 'bun:test'
import { ogCardDescription, ogCardThemeColor, ogCardTitle } from '../../../components/index'
import { color } from '../../../design/tokens'
import { fullSheetCard, previewStats, referenceName } from '../previewStats'
import type { InvitePreviewAnswer, PreviewAnswer, PreviewCard } from '../previewSummary'
import { inviteCard, previewWords, privateCard, sheetCard, titleCaseSlug } from '../previewSummary'

/**
 * A player thing's link preview in words: what the Worker writes
 * beside the unfurl and what the card draws must be the same words.
 */

const PILOT: PreviewAnswer = {
  kind: 'pilot',
  body: { name: 'Rosa Vance', callsign: 'Bonesaw', classRef: 'engineer', currentHP: 8 },
  ownerName: 'Rosa',
  gameName: 'Reclamation of the Wastes'
}

const MECH: PreviewAnswer = {
  kind: 'mech',
  body: { name: 'Gravedigger', chassisRef: 'scrapper', currentSP: 4 },
  ownerName: 'Rosa',
  gameName: null
}

const CRAWLER: PreviewAnswer = {
  kind: 'crawler',
  body: { name: 'Tenacity', type: 'augmented', techLevel: 2 },
  ownerName: null,
  gameName: 'Reclamation of the Wastes'
}

const PATTERN: PreviewAnswer = {
  kind: 'pattern',
  body: { name: 'Tow Rig', chassisRef: 'scrapper', systems: [], modules: [] },
  ownerName: 'alxjrvs',
  gameName: null
}

const NPC: PreviewAnswer = {
  kind: 'npc',
  body: { name: 'Old Mags', position: 'Medic', hitPoints: 6, currentHP: 4, damageType: 'HP' },
  ownerName: 'Rosa',
  gameName: null
}

const INVITE: InvitePreviewAnswer = {
  gameName: 'Reclamation of the Wastes',
  mediatedBy: 'alxjrvs'
}

const ADDRESS = 'intheunionnow.com/p/pilot/p-1'

const CARDS: [string, PreviewCard][] = [
  ['pilot', fullSheetCard(PILOT, ADDRESS)],
  ['mech', fullSheetCard(MECH, ADDRESS)],
  ['crawler', fullSheetCard(CRAWLER, ADDRESS)],
  ['pattern', fullSheetCard(PATTERN, ADDRESS)],
  ['npc', fullSheetCard(NPC, ADDRESS)],
  ['invite', inviteCard(INVITE, 'intheunionnow.com')],
  ['private', privateCard('intheunionnow.com')]
]

describe('the words beside the image are the words on it', () => {
  for (const [name, card] of CARDS) {
    test(name, () => {
      const words = previewWords(card)
      expect(words.title).toBe(ogCardTitle(card))
      expect(words.description).toBe(ogCardDescription(card))
      expect(words.themeColor).toBe(ogCardThemeColor(card))
    })
  }
})

describe('sheetCard', () => {
  test('a pilot: callsign, class, the player and the Campaign', () => {
    const card = sheetCard(PILOT, titleCaseSlug, ADDRESS)
    expect(card).toMatchObject({
      kind: 'sheet',
      title: 'Bonesaw',
      kicker: 'Pilot · Engineer',
      byline: "Rosa's pilot · Reclamation of the Wastes",
      tone: color.pilot
    })
  })

  test("a Campaign's crawler is named by its Campaign", () => {
    expect(sheetCard(CRAWLER, titleCaseSlug, ADDRESS)).toMatchObject({
      byline: 'Crew crawler · Reclamation of the Wastes',
      tone: color.crawler
    })
  })

  test('a pattern is user-made, credited only "Made by"', () => {
    expect(sheetCard(PATTERN, titleCaseSlug, ADDRESS)).toMatchObject({
      kind: 'userMade',
      kicker: 'Mech Pattern · Scrapper',
      madeBy: 'alxjrvs'
    })
  })

  test('a built NPC is user-made, in the Denizens navy, credited only "Made by"', () => {
    expect(sheetCard(NPC, titleCaseSlug, ADDRESS)).toMatchObject({
      kind: 'userMade',
      title: 'Old Mags',
      kicker: 'NPC · Medic',
      tone: color.adversary,
      madeBy: 'Rosa'
    })
  })

  test('an unassigned sheet says so plainly', () => {
    expect(sheetCard({ ...MECH, ownerName: null }, titleCaseSlug, ADDRESS)).toMatchObject({
      byline: 'A mech'
    })
  })
})

describe('inviteCard', () => {
  test('the Campaign and its Mediator', () => {
    expect(inviteCard(INVITE, 'intheunionnow.com')).toMatchObject({
      kind: 'invite',
      title: 'Reclamation of the Wastes',
      kicker: 'You’re invited · Player seat',
      summary: 'Mediated by alxjrvs.'
    })
  })
})

describe('previewStats', () => {
  test('a pilot reads its pools as the sheet does', () => {
    const stats = previewStats(PILOT)
    expect(stats.map(s => s.label)).toEqual(['HP', 'AP', 'TP', 'Mech'])
    expect(stats[0]?.value).toMatch(/^8\/\d+$/)
    // No published mech: the cell is empty, and names nobody's private mech.
    expect(stats[3]?.value).toBe('—')
  })

  test("a pilot's TP is their training points, and their crawler's Tech Level raises max HP", () => {
    const trained = { ...PILOT, body: { ...(PILOT.body as object), trainingPoints: 4 } }
    expect(previewStats(trained)[2]).toEqual({ label: 'TP', value: '4' })
    const max = (answer: PreviewAnswer) =>
      Number(String(previewStats(answer)[0]?.value).split('/')[1])
    expect(max({ ...PILOT, crawlerTechLevel: 'tech-3' }) - max(PILOT)).toBe(4)
  })

  test('a pilot names its published mech by chassis', () => {
    const stats = previewStats({ ...PILOT, mechChassisRef: 'scrapper' })
    expect(stats[3]).toEqual({ label: 'Mech', value: 'Scrapper' })
  })

  test('a pattern reads its chassis: TL, slots and SP', () => {
    expect(previewStats(PATTERN).map(s => s.label)).toEqual(['TL', 'SYS', 'MOD', 'SP'])
    expect(previewStats({ ...PATTERN, body: { chassisRef: 'no-such' } })).toEqual([])
  })

  test('a built NPC reads its hit points as the sheet does', () => {
    expect(previewStats(NPC)).toEqual([{ label: 'HP', value: '4/6' }])
  })

  test('a mech and a crawler read their structure', () => {
    expect(previewStats(MECH).map(s => s.label)).toEqual(['SP', 'EP', 'Heat'])
    expect(previewStats(CRAWLER).map(s => s.label)).toEqual(['TL', 'SP'])
    expect(previewStats(CRAWLER)[0]).toEqual({ label: 'TL', value: '2' })
  })

  test('names come from the reference, and fall back to words', () => {
    expect(referenceName('chassis', 'scrapper')).toBe('Scrapper')
    expect(referenceName('classes', 'no-such-class')).toBe('No Such Class')
  })
})
