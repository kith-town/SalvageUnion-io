/**
 * The line under a Page's art: what it shows and whose it is, with a link to
 * the artists on the About page (its "Artists" heading's anchor, from
 * `lib/headingAnchors`). About is a page of the site, never a route of the
 * app, so the link is a plain one in both.
 */

import { DOC_PAGES } from '../../../lib/docPages'
import { referenceEntityCopy } from '../../../messages/components-reference-entity'
import { InlineRef } from '../../atoms/InlineRef'
import { DOCUMENT_LINKS } from '../../entity/documentLinks'
import { EntitySurfaceProvider } from '../../entity/EntitySurface'

export function ArtCredit({ name }: { name: string }) {
  return (
    <>
      {referenceEntityCopy('artCredit', { name })}.{' '}
      <EntitySurfaceProvider value={DOCUMENT_LINKS}>
        <InlineRef href={`${DOC_PAGES.about.href}#artists`}>
          {referenceEntityCopy('artCreditArtists')}
        </InlineRef>
      </EntitySurfaceProvider>
    </>
  )
}
