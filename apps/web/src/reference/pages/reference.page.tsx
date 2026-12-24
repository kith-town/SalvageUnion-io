/**
 * `/reference/` — the Reference's home: the rules a table reaches for in its
 * side half, and beside them the book's Contents, each chapter opened by its
 * band, then Homebrew. The site's home (`/`) is its front door; this is where the
 * header's Reference link and the area rail's chapters land.
 * Server-rendered and static: every row is a plain link.
 */

import { bookName, SalvageUnionReference } from 'salvageunion-reference'
import { ContentsChapter, SplitFrame } from '../../components/index'
import { Tagline } from '../../components/Tagline'
import { buildChapters } from '../../lib/chapters'
import { SITE_URL, WEBSITE } from '../../lib/constants'
import { listingPages, MAIN_BOOK } from '../../lib/listingEntries'
import { pageTitle } from '../../lib/pageTitle'
import { atTheTable } from '../../lib/tableLookups'
import { pagesCopy } from '../../messages/reference-pages'
import type { PageModule, PageResult } from '../types'
import '../../lib/gameData'

/** What the Reference is made from: its books, and the main one's edition. */
function imprint(): string {
  const books = SalvageUnionReference.Sources.all()
  const main = books.find(book => bookName(book.name) === MAIN_BOOK)
  return pagesCopy('referenceImprint', { count: books.length, edition: main?.version ?? '' })
}

function page(): PageResult {
  const chapters = buildChapters()
  const title = pageTitle(pagesCopy('referenceHome'))
  const description = pagesCopy('referenceHomeDescription')
  const url = `${SITE_URL}/reference/`

  return {
    meta: {
      title,
      description,
      canonical: url,
      structuredData: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url,
        isPartOf: WEBSITE
      }
    },
    children: (
      <SplitFrame
        name={pagesCopy('referenceHome')}
        facts={<p className="su-halves__lede">{imprint()}</p>}
        side={
          <>
            {/* What a phone is opened for mid-session: ahead of the book's own order. */}
            <ContentsChapter
              id="at-the-table"
              title={pagesCopy('atTheTable')}
              tone="ink"
              rows={atTheTable()}
            />
            <Tagline />
          </>
        }
      >
        <section id="contents" aria-label={pagesCopy('contents')}>
          <div className="su-home__index su-front__index">
            {chapters.map(chapter => (
              <ContentsChapter
                key={chapter.id}
                id={chapter.id}
                title={chapter.title}
                tone={chapter.tone}
                rows={chapter.rows.map(row => ({
                  ...row,
                  stat: String(listingPages(row.schemaId).length)
                }))}
              />
            ))}
            {/* Players' own patterns, not the book's (ADR-061). */}
            <ContentsChapter
              id="homebrew"
              title={pagesCopy('homebrew')}
              tone="mech"
              rows={[{ label: pagesCopy('homebrewPatternsRow'), href: '/homebrew/' }]}
            />
          </div>
        </section>
      </SplitFrame>
    )
  }
}

export const referenceHomePage: PageModule = {
  pattern: '/reference',
  page
}
