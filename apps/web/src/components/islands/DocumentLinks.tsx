import type { ReactNode } from 'react'
import { DOCUMENT_LINKS } from '../entity/documentLinks'
import { EntitySurfaceProvider } from '../index'

/**
 * The entity links below it are reference pages, which live outside any
 * router: on a static page and in the app alike (where the surface's
 * router link would put a root-relative path under `/build/`), each one is a
 * plain `<a href>` that opens the page in the same tab.
 */
export function DocumentLinks({ children }: { children: ReactNode }) {
  return <EntitySurfaceProvider value={DOCUMENT_LINKS}>{children}</EntitySurfaceProvider>
}
