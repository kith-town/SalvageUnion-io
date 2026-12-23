/**
 * Who illustrated each book, as its credits page prints them. A book credits
 * its illustrators together and never says who drew which piece, so nothing
 * here names one artist for one picture.
 */

import type { RefSource } from 'salvageunion-reference'
import { SalvageUnionReference } from 'salvageunion-reference'
import { libCopy } from '../messages/lib'

const CONNOLLY = libCopy('alexConnolly')
const FRATER = libCopy('hamishFrater')
const SILVA = libCopy('francescoSilva')
const LAWLOR = libCopy('aledLawlor')
const LEE = libCopy('peterLee')
const PLEDGER = libCopy('mykellPledger')

const CORE = [CONNOLLY, FRATER, SILVA, LAWLOR]

/** Each book's "Illustration" credit, in the order its credits page prints. */
const BOOK_ILLUSTRATORS: Readonly<Record<string, readonly string[]>> = {
  'Salvage Union Workshop Manual': CORE,
  'Salvage Union Starter Set': CORE,
  'Reclamation of the Wastes': CORE,
  'The Hive': [LAWLOR],
  "Thatcher's Mech Base": [LAWLOR],
  'Relics of a Time Gone By': [LAWLOR],
  'We Were Here First!': [SILVA, LAWLOR],
  Rainmaker: [LAWLOR, LEE, CONNOLLY],
  'False Flag': [LEE, PLEDGER]
}

/** A book's illustrators in its own order; none for a source that is no book. */
export function illustratorsOf(book: string): readonly string[] {
  return BOOK_ILLUSTRATORS[book] ?? []
}

export type Artist = { name: string; books: RefSource[] }

/** Every artist with the books that credit them, both in the books' order. */
export function artists(): Artist[] {
  const byName = new Map<string, RefSource[]>()
  for (const book of SalvageUnionReference.Sources.all()) {
    for (const name of illustratorsOf(book.name)) {
      byName.set(name, [...(byName.get(name) ?? []), book])
    }
  }
  return [...byName].map(([name, books]) => ({ name, books }))
}
