/**
 * `/changelog.xml` — the changelog as an Atom feed (RFC 4287), for a reader
 * that follows the site: one entry a day (`gitChangelog.ts`), each linking
 * its week on `/changelog/` (a week's id is its Monday, `Changelog.tsx`). The page names it
 * in its head (`rel="alternate"`).
 *
 * A day's time is its date at midnight UTC: the history keeps the day
 * (`%ad`, short), and Atom asks for a time, so the feed adds none of its own.
 * Its items are the page's, each ending on its PR's link.
 */

import { longDay } from 'kithtown'
import type { ChangelogEntry } from 'kithtown/astro/changelog'
import { changelogItemHtml } from 'kithtown/astro/changelog'
import { SITE_URL } from '../../lib/constants'
import { escapeMarkup, SITE_NAME } from '../../lib/documentHead'
import { readChangelogDays } from '../../lib/gitChangelog'
import { pagesCopy } from '../../messages/reference-pages'
import type { EndpointModule } from '../types'

/** The feed's own address, and the page it stands for. */
export const CHANGELOG_FEED_PATH = '/changelog.xml'
const PAGE = `${SITE_URL}/changelog/`

/** The Monday of a day's week: the id its week carries on the page. */
function mondayOf(date: string): string {
  const at = new Date(`${date}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7))
  return at.toISOString().slice(0, 10)
}

/** An item opens on a capital, as on the page. */
const sentence = (item: string) => item.charAt(0).toUpperCase() + item.slice(1)

const stamp = (date: string) => `${date}T00:00:00Z`

function entryXml(entry: ChangelogEntry): string {
  const content = `<ul>${entry.items.map(item => `<li>${changelogItemHtml(sentence(item))}</li>`).join('')}</ul>`
  return [
    '<entry>',
    `<title>${longDay(entry.date)}</title>`,
    `<id>${PAGE}#${entry.date}</id>`,
    `<link href="${PAGE}#${mondayOf(entry.date)}"/>`,
    `<updated>${stamp(entry.date)}</updated>`,
    `<content type="html">${escapeMarkup(content)}</content>`,
    '</entry>'
  ].join('')
}

/** The feed for `entries`, newest day first. */
export function changelogFeed(entries: readonly ChangelogEntry[]): string {
  const updated = entries[0] ? stamp(entries[0].date) : stamp('1970-01-01')
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `<title>${escapeMarkup(`${pagesCopy('changelog')} · ${SITE_NAME}`)}</title>`,
    `<subtitle>${escapeMarkup(pagesCopy('changelogDescription'))}</subtitle>`,
    `<id>${PAGE}</id>`,
    `<link rel="alternate" type="text/html" href="${PAGE}"/>`,
    `<link rel="self" type="application/atom+xml" href="${SITE_URL}${CHANGELOG_FEED_PATH}"/>`,
    `<updated>${updated}</updated>`,
    `<author><name>${escapeMarkup(SITE_NAME)}</name></author>`,
    ...entries.map(entryXml),
    '</feed>'
  ].join('')
}

export const changelogFeedEndpoint: EndpointModule = {
  pattern: CHANGELOG_FEED_PATH.slice(1),
  contentType: 'application/atom+xml; charset=utf-8',
  body: () => changelogFeed(readChangelogDays())
}
