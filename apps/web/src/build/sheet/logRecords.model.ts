/**
 * The Change Log's lines for a field the sheet keeps as a record, not one
 * value: the Scrap pool by Tech Level, a part's condition or uses by its slug,
 * the crawler's bays and their crew. Each thing that moved reads as a line of
 * its own ("Escape Hatch: Intact → Damaged"), and what did not move is not said.
 */

import type { CrawlerNpcState } from 'game-domain/schemas/crawler'
import { SalvageUnionReference } from 'salvageunion-reference'
import { resolveModuleRef, resolveSystemRef } from 'salvageunion-reference/rules'
import { resolveCrawlerBay } from '../../lib/crawlerRefs'
import { resolveEquipment } from '../../lib/rules/pilotInventory'
import { buildLogCopy } from '../../messages/build-log'

/** What moved, in words: a named value's two sides, or a sentence. */
type RecordLine = { label: string; before: string; after: string } | { text: string }

type Entries = Readonly<Record<string, unknown>>

/** How a record says one of its keys, and that key's value (`undefined`: absent). */
type Entry = { label: (key: string) => string; say: (value: unknown) => string }

const CONDITION: Record<string, string> = {
  intact: buildLogCopy('intact'),
  damaged: buildLogCopy('damaged'),
  destroyed: buildLogCopy('destroyed')
}

const condition = (value: unknown): string =>
  CONDITION[typeof value === 'string' ? value : 'intact'] ?? buildLogCopy('intact')

const count = (value: unknown): string => String(value ?? 0)

/** Uses are kept as what is left; an absent count is a full one. */
const usesLeft = (value: unknown): string =>
  value === undefined ? buildLogCopy('allUses') : String(value)

const used = (value: unknown): string => buildLogCopy(value === true ? 'used' : 'unused')

/** A part by its slug; a second copy's key ends in its number (`slug#2`, `equipmentCopies`). */
function part(resolve: (slug: string) => { name: string } | null | undefined) {
  return (key: string): string => {
    const [slug = key, copy] = key.split('#')
    const name = resolve(slug)?.name ?? slug
    return copy === undefined ? name : `${name} ${copy}`
  }
}

const mechPart = part(slug => resolveSystemRef(slug) ?? resolveModuleRef(slug))
const equipment = part(resolveEquipment)
const usesOf = (name: (key: string) => string) => (key: string) =>
  buildLogCopy('uses', { name: name(key) })

const EXOTIC: Record<string, string> = {
  bio: buildLogCopy('bio'),
  chimerium: buildLogCopy('chimerium'),
  inertNanites: buildLogCopy('inertNanites'),
  activeNanites: buildLogCopy('activeNanites')
}

const RECORDS: Record<string, Entry> = {
  scrapPool: {
    label: key => EXOTIC[key] ?? buildLogCopy('techScrap', { tl: key.replace('tl', '') }),
    say: count
  },
  systemConditions: { label: part(resolveSystemRef), say: condition },
  moduleConditions: { label: part(resolveModuleRef), say: condition },
  equipmentConditions: { label: equipment, say: condition },
  itemUses: { label: usesOf(mechPart), say: usesLeft },
  equipmentUses: { label: usesOf(equipment), say: usesLeft }
}

const entriesOf = (value: unknown): Entries | null =>
  value === null || value === undefined
    ? {}
    : typeof value === 'object' && !Array.isArray(value)
      ? (value as Entries)
      : null

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function entryLines(entry: Entry, before: Entries, after: Entries): RecordLine[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(key => {
    const line = {
      label: entry.label(key),
      before: entry.say(before[key]),
      after: entry.say(after[key])
    }
    return line.before === line.after ? [] : [line]
  })
}

/** A crew NPC's moved parts: its bay's condition, its name, its HP, and the rest as "details". */
function npcLines(
  name: string,
  maxHp: number | undefined,
  before: Partial<CrawlerNpcState>,
  after: Partial<CrawlerNpcState>
): RecordLine[] {
  const lines: RecordLine[] = []
  const move = (label: string, was: string, now: string) => {
    if (was !== now) lines.push({ label, before: was, after: now })
  }
  const none = buildLogCopy('none')
  move(name, condition(before.condition), condition(after.condition))
  move(buildLogCopy('crewOf', { bay: name }), before.npcName || none, after.npcName || none)
  const hp = (npc: Partial<CrawlerNpcState>) => String(npc.npcCurrentHP ?? maxHp ?? none)
  move(buildLogCopy('crewHp', { bay: name }), hp(before), hp(after))
  const rest = (npc: Partial<CrawlerNpcState>) => [npc.npcDescription ?? '', npc.npcFacts ?? []]
  if (!same(rest(before), rest(after)))
    lines.push({ text: buildLogCopy('detailsChanged', { name }) })
  return lines
}

type Bay = CrawlerNpcState & { bayRef: string }

const baysOf = (value: unknown): Bay[] | null =>
  value === null || value === undefined
    ? []
    : Array.isArray(value) &&
        value.every(bay => typeof (bay as { bayRef?: unknown } | null)?.bayRef === 'string')
      ? (value as Bay[])
      : null

function bayLines(before: Bay[], after: Bay[]): RecordLine[] {
  const name = (bay: Bay) => resolveCrawlerBay(bay.bayRef)?.name ?? bay.bayRef
  const not = (list: Bay[]) => (bay: Bay) => !list.some(other => other.bayRef === bay.bayRef)
  const names = (list: Bay[]) => list.map(name).join(', ')
  const [gone, come] = [before.filter(not(after)), after.filter(not(before))]
  return [
    ...(gone.length > 0 ? [{ text: buildLogCopy('removed', { names: names(gone) }) }] : []),
    ...(come.length > 0 ? [{ text: buildLogCopy('added', { names: names(come) }) }] : []),
    ...before.flatMap(bay => {
      const now = after.find(other => other.bayRef === bay.bayRef)
      const npc = resolveCrawlerBay(bay.bayRef)?.npc
      return now ? npcLines(name(bay), npc?.hitPoints, bay, now) : []
    })
  ]
}

const slugsOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter(slug => typeof slug === 'string') : []

/** What a record field's write moved, a line each; null for a field that is no record. */
export function recordLines(field: string, before: unknown, after: unknown): RecordLine[] | null {
  if (field === 'crawlerBays') {
    const [was, now] = [baysOf(before), baysOf(after)]
    return was && now ? bayLines(was, now) : null
  }
  if (field === 'usedAbilities') {
    const spent = (value: unknown) =>
      Object.fromEntries(slugsOf(value).map(slug => [slug, true] as const))
    const label = part(slug => SalvageUnionReference.Abilities.getBySlug(slug))
    return entryLines({ label, say: used }, spent(before), spent(after))
  }
  const [was, now] = [entriesOf(before), entriesOf(after)]
  if (!was || !now) return null
  if (field === 'typeNpc') return npcLines(buildLogCopy('typeNpc'), undefined, was, now)
  const entry = RECORDS[field]
  return entry ? entryLines(entry, was, now) : null
}
