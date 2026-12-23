/**
 * The line under a Page's art: what it shows and who illustrated the book it
 * is from (the page's band cites the book). The books credit their illustrators together on the
 * credits page and never say who drew which piece, so the line credits the
 * book's illustrators and claims no one of them for the piece.
 */

import type { RefMetaEntity } from 'salvageunion-reference'
import { referenceEntityCopy } from '../../../messages/components-reference-entity'

const CORE = referenceEntityCopy('illustratorsCore')
const LAWLOR = referenceEntityCopy('illustratorsLawlor')

/** Each book's "Illustration" credit, in the order its credits page prints. */
export const BOOK_ILLUSTRATORS: Readonly<Record<string, string>> = {
  'Salvage Union Workshop Manual': CORE,
  'Salvage Union Starter Set': CORE,
  'Reclamation of the Wastes': CORE,
  'The Hive': LAWLOR,
  "Thatcher's Mech Base": LAWLOR,
  'Relics of a Time Gone By': LAWLOR,
  'We Were Here First!': referenceEntityCopy('illustratorsWeWereHereFirst'),
  Rainmaker: referenceEntityCopy('illustratorsRainmaker'),
  'False Flag': referenceEntityCopy('illustratorsFalseFlag')
}

export function artCredit(entity: RefMetaEntity, name: string): string {
  const book = 'source' in entity && typeof entity.source === 'string' ? entity.source : undefined
  const illustrators = book ? BOOK_ILLUSTRATORS[book] : undefined
  return illustrators
    ? referenceEntityCopy('artCreditIllustrators', { name, illustrators })
    : referenceEntityCopy('artCredit', { name })
}
