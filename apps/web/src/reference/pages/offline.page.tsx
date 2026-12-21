/**
 * `/offline` — what the service worker answers a page navigation with when the
 * network will not and the device holds no copy of that page (`OFFLINE_PAGE`,
 * `src/pwa.ts`). Precached, so it is on the device with the home page and the
 * builder's shell, the two places its links lead: both open offline.
 */

import { Offline } from '../../components/Offline'
import { pageTitle } from '../../lib/pageTitle'
import { componentsCopy } from '../../messages/components'
import type { PageModule, PageResult } from '../types'

function page(): PageResult {
  return {
    meta: {
      title: pageTitle(componentsCopy('offline')),
      description: componentsCopy('offlineNoSavedCopy'),
      noindex: true
    },
    children: <Offline />
  }
}

export const offlinePage: PageModule = {
  pattern: '/offline',
  page
}
