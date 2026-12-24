/** Each listing's and chapter's own sentence (`messages/reference-lists.ts`), by its id. */
import { listsCopy } from '../messages/reference-lists'

const LISTINGS: Readonly<Record<string, string>> = {
  abilities: listsCopy('abilities'),
  'bio-titans': listsCopy('bioTitans'),
  chassis: listsCopy('chassis'),
  classes: listsCopy('classes'),
  'crawler-bays': listsCopy('crawlerBays'),
  'crawler-tech-levels': listsCopy('crawlerTechLevels'),
  crawlers: listsCopy('crawlers'),
  creatures: listsCopy('creatures'),
  distances: listsCopy('distances'),
  drones: listsCopy('drones'),
  equipment: listsCopy('equipment'),
  factions: listsCopy('factions'),
  guides: listsCopy('guides'),
  keywords: listsCopy('keywords'),
  meld: listsCopy('meld'),
  modules: listsCopy('modules'),
  npcs: listsCopy('npcs'),
  'roll-tables': listsCopy('rollTables'),
  sources: listsCopy('sources'),
  squads: listsCopy('squads'),
  systems: listsCopy('systems'),
  'tech-levels': listsCopy('techLevels'),
  traits: listsCopy('traits'),
  vehicles: listsCopy('vehicles')
}

const CHAPTERS: Readonly<Record<string, string>> = {
  'pilot-bay': listsCopy('pilotsChapter'),
  'mech-workshop': listsCopy('mechsChapter'),
  'union-crawler': listsCopy('crawlerChapter'),
  denizens: listsCopy('npcsChapter'),
  'rules-reference': listsCopy('rulesChapter')
}

function described(from: Readonly<Record<string, string>>, id: string): string {
  const sentence = from[id]
  if (sentence === undefined) throw new Error(`No description for "${id}": add its sentence`)
  return sentence
}

/** What a listing's page is, for a search engine and a link preview. */
export const listingDescription = (schemaId: string): string => described(LISTINGS, schemaId)

/** What a chapter's page is, the same way. */
export const chapterDescription = (chapterId: string): string => described(CHAPTERS, chapterId)
