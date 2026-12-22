/**
 * `/changelog.xml` — the changelog as an Atom feed (RFC 4287), for a reader
 * that follows the site: one entry a day, as the page sets them
 * (`gitChangelog.ts`), each linking that day's heading on `/changelog/`
 * (its id is its date, `src/lib/headingAnchors.tsx`). The page names it
 * in its head (`rel="alternate"`).
 *
 * A day's time is its date at midnight UTC: the history keeps the day
 * (`%ad`, short), and Atom asks for a time, so the feed adds none of its own.
 * Its items are the page's, inline markdown: a PR link becomes a link, the
 * rest escaped text.
 */

import { longDay } from 'kithtown'
import { SITE_URL } from '../../lib/constants'
import { escapeMarkup, SITE_NAME } from '../../lib/documentHead'
import { readChangelog } from '../../lib/gitChangelog'
import { pagesCopy } from '../../messages/reference-pages'
import type { ChangelogEntry } from '../Changelog'
import type { EndpointModule } from '../types'

/** The feed's own address, and the page it stands for. */
export const CHANGELOG_FEED_PATH = '/changelog.xml'
const PAGE = `${SITE_URL}/changelog/`

const LINK = /\[([^\]]+)\]\((https:[^)\s]+)\)/g

/** One item's inline markdown as HTML: its links linked, the rest escaped. */
function itemHtml(item: string): string {
  let html = ''
  let last = 0
  for (const match of item.matchAll(LINK)) {
    const [whole, text = '', href = ''] = match
    const at = match.index ?? 0
    html += `${escapeMarkup(item.slice(last, at))}<a href="${escapeMarkup(href)}">${escapeMarkup(text)}</a>`
    last = at + whole.length
  }
  return html + escapeMarkup(item.slice(last))
}

const stamp = (date: string) => `${date}T00:00:00Z`

function entryXml(entry: ChangelogEntry): string {
  const url = `${PAGE}#${entry.date}`
  const content = `<ul>${entry.items.map(item => `<li>${itemHtml(item)}</li>`).join('')}</ul>`
  return [
    '<entry>',
    `<title>${longDay(entry.date)}</title>`,
    `<id>${url}</id>`,
    `<link href="${url}"/>`,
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
  body: () => changelogFeed(readChangelog())
}
