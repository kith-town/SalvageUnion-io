import { longDay } from 'kithtown'
import type { CSSProperties } from 'react'
import { InlineMarkdown } from '../components/app'
import { CHAPTER_BAND_COLOR, EmptyState, TitledBox } from '../components/index'
import { space } from '../design/tokens'
import { referenceCopy } from '../messages/reference'

const LIST = {
  display: 'flex',
  flexDirection: 'column',
  gap: space[16],
  listStyle: 'none'
} satisfies CSSProperties

/** One day of `main`'s history (`gitChangelog.ts`). */
export type ChangelogEntry = {
  /** YYYY-MM-DD. */
  date: string
  /** The day's squash titles, in history's order. */
  items: ChangelogItem[]
}

export type ChangelogItem = {
  /** A feature, or a fix or a speed-up. */
  kind: 'new' | 'fixed'
  /** The squash title's words, inline markdown. */
  text: string
  /** The pull request it came from. */
  pr?: { label: string; href: string }
}

/** A day with more items than this sorts them under New and Fixed. */
const GROUP_FROM = 4

/** A day's items as its lists: one, or what is new then what is fixed. */
function dayLists(items: ChangelogItem[]): { label?: string; items: ChangelogItem[] }[] {
  const fresh = items.filter(item => item.kind === 'new')
  const fixed = items.filter(item => item.kind === 'fixed')
  if (items.length <= GROUP_FROM || fresh.length === 0 || fixed.length === 0) return [{ items }]
  return [
    { label: referenceCopy('changelogNew'), items: fresh },
    { label: referenceCopy('changelogFixed'), items: fixed }
  ]
}

type ChangelogProps = {
  entries: ChangelogEntry[]
}

/** The band: the changelog's chapter, rules blue (the page's own band), ink speckled. */
const BAND = {
  background: CHAPTER_BAND_COLOR.rules,
  color: 'var(--color-tone-ink)',
  grain: 'ink',
  ink: false
} as const

/**
 * Presentational, data-source-agnostic renderer for `/changelog`.
 *
 * Each entry is a `TitledBox`, the cut-out head every other card wears: a band
 * in the page's rules blue, the date notched into its foot on a tab of the
 * paper below (in ink). The bullets are the paper body the tab opens into.
 */
export function Changelog({ entries }: ChangelogProps) {
  if (entries.length === 0) {
    return <EmptyState variant="quiet" body={referenceCopy('noChangelogEntriesYet')} />
  }

  return (
    <ol style={LIST}>
      {entries.map(entry => (
        <li key={entry.date}>
          {/* `h2`: each entry is a direct division of the changelog, under
              its one `h1`. */}
          <TitledBox
            as="article"
            title={longDay(entry.date)}
            titleContent={<time dateTime={entry.date}>{longDay(entry.date)}</time>}
            titleAs="h2"
            paint={BAND}
          >
            {dayLists(entry.items).map(list => (
              <div key={list.label ?? ''}>
                {list.label && <h3 className="su-changelog__kind">{list.label}</h3>}
                <ul className="su-changelog__items">
                  {list.items.map(item => (
                    <li key={item.pr?.href ?? item.text}>
                      <InlineMarkdown text={item.text} />
                      {item.pr && (
                        <a className="su-changelog__pr" href={item.pr.href}>
                          {item.pr.label}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </TitledBox>
        </li>
      ))}
    </ol>
  )
}
