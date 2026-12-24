/**
 * `/` — the site's front door (`HomeFront`): what the site is and its two first
 * steps on the dark half, and the parts of the site as tabs over the book's
 * paintings. Search is the Union bar's, as on every other page.
 * Server-rendered and static: every tab and action is a plain link.
 */

import { DEFAULT_DESCRIPTION, SITE_URL, WEBSITE } from '../../lib/constants'
import { pageTitle } from '../../lib/pageTitle'
import { RESULTS_PAGE, SEARCH_PARAM } from '../../lib/searchHref'
import { pagesCopy } from '../../messages/reference-pages'
import { HomeFront } from '../HomeFront'
import type { PageModule, PageResult } from '../types'
import '../../lib/gameData'

/** The site's name and what this page is: there is no page name to put ahead of it. */
const TITLE = `${pageTitle()} · ${pagesCopy('homeTitle')}`

function page(): PageResult {
  return {
    meta: {
      title: TITLE,
      description: DEFAULT_DESCRIPTION,
      preloadScriptFont: true,
      structuredData: {
        '@context': 'https://schema.org',
        ...WEBSITE,
        alternateName: pagesCopy('salvageUnionSrd'),
        description: DEFAULT_DESCRIPTION,
        // The search has an address (`/search/?q=`), so the site says where.
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${SITE_URL}${RESULTS_PAGE}?${SEARCH_PARAM}={search_term_string}`
          },
          'query-input': 'required name=search_term_string'
        }
      }
    },
    children: <HomeFront />
  }
}

export const indexPage: PageModule = {
  pattern: '/',
  page
}
