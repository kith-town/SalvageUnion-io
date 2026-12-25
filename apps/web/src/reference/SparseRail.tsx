// A sparse Page's side column (EDL form 5, the Page): who uses the entity and
// the rules that explain it. Its neighbours in its list are the Page's foot
// (`NeighbourRow`), as an ability's Preceding and Next are. Used by lists every
// user, kind and name, under the full count: a long list stops on a whole row
// and "Show all" opens the rest in place, so nothing in the rail scrolls. The
// rules come first, then the long list, and every piece stands whole. Every
// entry is a term (E27): a real link to its page on the SRD's surface, so the
// keyboard reaches it and it works with no script.
import { Mention, TitledBox } from '../components/index'
import { ReferenceSurface } from '../components/ReferenceSurface'
import type { SideLinkList } from '../components/SideLinks'
import { SideLinks } from '../components/SideLinks'
import type { SparseRail as Rail } from '../lib/sparseRail'
import { referenceCopy } from '../messages/reference'

/** A chapter's tone as the colour token a TitledBox's band paints (`--color-<token>`). */
const BAND_TOKEN: Record<string, string> = {
  rules: 'wk-line',
  denizen: 'denizen-band',
  play: 'crawler-band',
  build: 'pilot'
}

/** The most rows Used by shows before "Show all"; one or two past it just show. */
const USED_BY_ROWS = 20
const USED_BY_SPARE = 2

function UsedByRows({ users }: { users: Rail['usedBy'] }) {
  return (
    <ul className="su-sparse-rail__rows">
      {users.map(user => (
        <li key={user.ref.id} className="su-sparse-rail__row">
          <Mention entityRef={user.ref} goes>
            {user.name}
          </Mention>
          <span className="su-sparse-rail__kind">{user.kind}</span>
        </li>
      ))}
    </ul>
  )
}

export function SparseRail({
  rail,
  tone: chapterTone,
  sideLinks
}: {
  rail: Rail
  tone: string
  /** The tables the entry is rolled on, the rail's last piece. */
  sideLinks?: SideLinkList
}) {
  const { usedBy, rules } = rail
  const tone = BAND_TOKEN[chapterTone] ?? chapterTone
  const linked = (sideLinks?.rows.length ?? 0) > 0
  // An empty piece fills nothing: it is not drawn, and a rail with none is none.
  if (usedBy.length === 0 && rules.length === 0 && !linked) return null
  const shown = usedBy.length > USED_BY_ROWS + USED_BY_SPARE ? USED_BY_ROWS : usedBy.length
  const pieces = [
    rules.length > 0 && (
      <TitledBox
        key="rules"
        title={referenceCopy('relatedRules')}
        titleAs="h2"
        tone={tone}
        className="su-sparse-rail__piece"
        bodyClassName="su-sparse-rail__body"
      >
        <ul className="su-sparse-rail__list">
          {rules.map(rule => (
            <li key={rule.ref.id}>
              <Mention entityRef={rule.ref} goes>
                {rule.name}
              </Mention>
            </li>
          ))}
        </ul>
      </TitledBox>
    ),
    usedBy.length > 0 && (
      <TitledBox
        key="used-by"
        title={referenceCopy('usedBy')}
        titleAs="h2"
        tone={tone}
        className="su-sparse-rail__piece"
        bodyClassName="su-sparse-rail__body"
      >
        <p className="su-sparse-rail__count">
          {usedBy.length === 1
            ? referenceCopy('usedByOne')
            : referenceCopy('usedByCount', { count: usedBy.length })}
        </p>
        <UsedByRows users={usedBy.slice(0, shown)} />
        {shown < usedBy.length && (
          <details className="su-sparse-rail__more">
            <summary>{referenceCopy('usedByAll', { count: usedBy.length })}</summary>
            <UsedByRows users={usedBy.slice(shown)} />
          </details>
        )}
      </TitledBox>
    ),
    linked && sideLinks && (
      <SideLinks key="side-links" list={sideLinks} className="su-sparse-rail__piece" />
    )
  ].filter(Boolean)
  return (
    <ReferenceSurface>
      <aside
        className="su-sparse-rail"
        aria-label={referenceCopy('relatedRules')}
        // Where else the entry is named is the screen's way on: paper prints the entry (RR6-08).
        data-print="hide"
      >
        {pieces}
      </aside>
    </ReferenceSurface>
  )
}
