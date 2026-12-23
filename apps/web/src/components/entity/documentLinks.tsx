/**
 * Links that leave the app: a surface value whose links are plain anchors,
 * for a page of the site (a book's page, About) no router owns.
 */

import type { ComponentProps } from 'react'
import type { EntitySurfaceValue } from './entitySurfaceContext'

type RouterLink = NonNullable<EntitySurfaceValue['linkAs']>

function DocumentAnchor({ children, ...rest }: ComponentProps<RouterLink>) {
  return <a {...rest}>{children}</a>
}

export const DOCUMENT_LINKS = { linkAs: DocumentAnchor } satisfies Partial<EntitySurfaceValue>
