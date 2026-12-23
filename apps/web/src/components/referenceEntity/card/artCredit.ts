/**
 * The line under a Page's art: what it shows and who illustrated the book it
 * is from (the page's band cites the book).
 */

import type { RefMetaEntity } from 'salvageunion-reference'
import { illustratorsOf } from '../../../lib/illustrators'
import { referenceEntityCopy } from '../../../messages/components-reference-entity'

const NAMES = new Intl.ListFormat('en-GB', { type: 'conjunction' })

export function artCredit(entity: RefMetaEntity, name: string): string {
  const book = 'source' in entity && typeof entity.source === 'string' ? entity.source : ''
  const illustrators = NAMES.format(illustratorsOf(book))
  return illustrators
    ? referenceEntityCopy('artCreditIllustrators', { name, illustrators })
    : referenceEntityCopy('artCredit', { name })
}
