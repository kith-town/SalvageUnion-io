import type { ChangelogWeek } from 'kithtown/astro/changelog'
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

/** The weeks a page opens on; the ones before fold under Older changes. */
const RECENT_WEEKS = 4

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })

/** "Week of 21 December", with its year where that is not the newest week's. */
function weekTitle(week: string, newest: string): string {
  const year = week.slice(0, 4)
  const day = DAY.format(new Date(`${week}T00:00:00Z`))
  return referenceCopy('changelogWeek', {
    day: year === newest.slice(0, 4) ? day : `${day} ${year}`
  })
}

/** The band: the changelog's chapter, rules blue (the page's own band), ink speckled. */
const BAND = {
  background: CHAPTER_BAND_COLOR.rules,
  color: 'var(--color-tone-ink)',
  grain: 'ink',
  ink: false
} as const

function Weeks({ weeks, newest }: { weeks: readonly ChangelogWeek[]; newest: string }) {
  return (
    <ol style={LIST}>
      {weeks.map(({ week, items }) => (
        <li key={week} id={week}>
          {/* `h2`: each week is a direct division of the changelog, under
              its one `h1`. */}
          <TitledBox
            as="article"
            title={weekTitle(week, newest)}
            titleContent={<time dateTime={week}>{weekTitle(week, newest)}</time>}
            titleAs="h2"
            paint={BAND}
          >
            {(['new', 'fixed'] as const).map(kind => {
              const list = items.filter(item => item.kind === kind)
              return (
                list.length > 0 && (
                  <div key={kind}>
                    <h3 className="su-changelog__kind">
                      {kind === 'new'
                        ? referenceCopy('changelogNew')
                        : referenceCopy('changelogFixed')}
                    </h3>
                    <ul className="su-changelog__items">
                      {list.map(item => (
                        <li key={`${item.pr ?? ''}${item.text}`}>
                          <InlineMarkdown text={item.text} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              )
            })}
          </TitledBox>
        </li>
      ))}
    </ol>
  )
}

/**
 * Presentational, data-source-agnostic renderer for `/changelog`.
 *
 * Each week is a `TitledBox`, the cut-out head every other card wears: a band
 * in the page's rules blue, the week notched into its foot on a tab of the
 * paper below (in ink), what is new and then what is fixed in the body.
 */
export function Changelog({ weeks }: { weeks: readonly ChangelogWeek[] }) {
  const [newest] = weeks
  if (!newest) {
    return <EmptyState body={referenceCopy('noChangelogEntriesYet')} />
  }
  const older = weeks.slice(RECENT_WEEKS)
  return (
    <>
      <Weeks weeks={weeks.slice(0, RECENT_WEEKS)} newest={newest.week} />
      {older.length > 0 && (
        <details className="su-changelog__older">
          <summary className="su-focus-ring">{referenceCopy('changelogOlder')}</summary>
          <Weeks weeks={older} newest={newest.week} />
        </details>
      )}
    </>
  )
}
