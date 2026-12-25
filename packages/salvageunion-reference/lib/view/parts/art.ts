/** An entity's ART: its artwork (cut out where it can be), or none. Nothing stands in for missing art. */

import { getArtUrl } from '../../assets'
import type { RefMetaEntity } from '../../schemas/index'
import type { EntityArt } from '../types'

/** The model's art: the image, or no art place at all. */
export function entityArt(entity: RefMetaEntity): EntityArt {
  const url = getArtUrl(entity)
  return url ? { kind: 'image', url } : { kind: 'none' }
}
