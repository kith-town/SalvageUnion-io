import type { CSSProperties, ElementType, ReactNode, Ref } from 'react'
import { isValidElement } from 'react'
import { borderWidth, font, fontSize, space, themed, weight } from '../../design/tokens'
import { cn } from '../../lib/cn'
import type { ChipSet } from '../entity'
import { Chips } from '../entity'
import { capsLabel } from './capsLabel'
import { FOCUS_RING } from './interaction'
import { POSTER_STAMP } from './posterStamp'
import type { SlabCount } from './slabSummary'
import { slabSummary, summaryFacts } from './slabSummary'

/** A caps label: the condensed face in capitals (ruleset §3.12). */
const CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

export type { SlabCount } from './slabSummary'

const NO_CHIPS: ChipSet = { durations: [], facts: [], tags: [] }

/** A `SlabCount`, not a node: an object with a label and a value. */
function isSlabCount(count: unknown): count is SlabCount {
  return (
    typeof count === 'object' &&
    count !== null &&
    !isValidElement(count) &&
    'label' in count &&
    'value' in count
  )
}

/** One value count or several (a loadout's `SYSTEMS | 3/4`, `MODULES | 2/3`). */
function slabCounts(count: unknown): readonly SlabCount[] | undefined {
  if (isSlabCount(count)) return [count]
  if (Array.isArray(count) && count.length > 0 && count.every(isSlabCount)) return count
  return undefined
}

type SlabProps = {
  /** Section label, e.g. 'Systems' */
  label: ReactNode
  /**
   * Element for the label. Defaults to `span`: inside an entity card a slab is
   * a visual separator, not a document heading. Prose pages (the about/back
   * pages) that use it as their real section head pass `h2` so the outline and
   * screen-reader navigation still work.
   */
  as?: ElementType
  /**
   * A muted note after the label or rule: a choice ('Choose 1'), a state
   * ('5/6 slots'), whose tree it is. Never a tally of the items the section
   * lists — sections don't count themselves. A VALUE count is a
   * `SlabCount`, drawn as a label-first Stat chip (`SLOTS | 3/6`); several
   * draw side by side.
   */
  count?: ReactNode | SlabCount | readonly SlabCount[]
  /**
   * Trailing section controls after the leader rule (e.g. a per-section Edit
   * toggle or an always-available '+ Add'). Optional and additive — existing
   * consumers render unchanged.
   */
  actions?: ReactNode
  className?: string
  /** For a region that names itself by its slab (`aria-labelledby`). */
  id?: string
  /** The label's element, for a host that moves focus to its heading. */
  ref?: Ref<HTMLElement>
  /**
   * `-1` makes the label a programmatic focus target, wearing the focus ring:
   * where focus lands when the thing it was on disappears (EntitySearcher's
   * selection rail, after its last entry is removed). Never `0`: a heading is
   * not a tab stop.
   */
  tabIndex?: -1
  /**
   * `mini`: the head at the Mini Size (18px), for a section inside a
   * contentful Mini (a crawler bay's Bay Info and When Damaged; R12: a Mini's
   * headers and expanders are its Size).
   */
  size?: 'mini'
}

const ROW = {
  alignItems: 'center',
  display: 'flex',
  gap: space[6]
} satisfies CSSProperties

const COUNT = {
  color: themed.wkMuted,
  flexShrink: 0,
  fontFamily: font.body,
  fontSize: fontSize.chip,
  fontWeight: weight.bold,
  letterSpacing: 'normal',
  lineHeight: 'calc(1 / 0.75)',
  textTransform: 'none'
} satisfies CSSProperties

/**
 * A hint at the rule's end ("The Mediator runs it; …") wraps rather than
 * squeezing the stamp: it gives way first, right-aligned under itself.
 */
const HINT = { ...COUNT, flexShrink: 1, minWidth: 0, textAlign: 'right' } satisfies CSSProperties

/** A value count: the chip, then its muted note. */
const COUNT_STAT = {
  alignItems: 'center',
  display: 'inline-flex',
  flexShrink: 0,
  gap: space[6]
} satisfies CSSProperties

/**
 * Composed with `POSTER_STAMP`, which supplies face, caps, weight and tracking:
 * the Mini's 18px, its chip type. A label longer than its row wraps between its
 * words rather than pushing the rule off the page; a word is never cut
 * (`min-content`).
 */
const LABEL = {
  alignItems: 'center',
  display: 'inline-flex',
  flexShrink: 1,
  minWidth: 'min-content',
  // A page's own rung where it sets one (a class's trees, `pages-class.css`).
  fontSize: 'var(--su-stamp-size, var(--text-chip))',
  lineHeight: 1,
  minHeight: 'var(--size-mini)',
  paddingBottom: 0,
  paddingInline: space[6],
  paddingTop: 0
} satisfies CSSProperties

const RULE = {
  borderTopColor: themed.ink50,
  borderTopStyle: 'solid',
  borderTopWidth: borderWidth.hairline,
  flex: '1 1 0%',
  height: 0,
  minWidth: space[12]
} satisfies CSSProperties

/**
 * Its actions wrap onto lines of their own before the row runs off a phone;
 * the lines they wrap into are filled (`.su-slab__actions`, `containers.css`).
 */
const ACTIONS = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: space[6],
  justifyContent: 'flex-end',
  minWidth: 0
} satisfies CSSProperties

/**
 * The section header (ruleset §5 atom 7; design-spec §2.10 `.slab`): a label on
 * an ink rule (`su-rule-head`). At the Mini Size it is the solid ink stamp,
 * paper text, then an ink hairline leader running to its count. Every section head is this one Slab: it takes no variant, since
 * a dashed head would read as user-made (ruleset §3.9, hard rule R1). It
 * replaced the centred rust `SectionHeader` and the roster's column headings.
 */
export function Slab({ label, as, count, actions, className, id, ref, tabIndex, size }: SlabProps) {
  const Label = as ?? 'span'
  const counts = slabCounts(count)
  // The label-on-rule head. The name in condensed caps
  // over a 2px ink rule, a value count as plain tabular numerals (`7/7 SLOTS`)
  // rather than a chip, its controls on the label's line.
  if (size !== 'mini') {
    const tally = counts ? (
      <span className="su-rule-head__tallies">
        {counts.map(entry => (
          <span
            key={String(entry.label)}
            className={cn('su-rule-head__tally', CAPS)}
            data-state={entry.state === 'critical' ? 'critical' : undefined}
            title={entry.title}
          >
            <b>{entry.value}</b>
            {entry.max !== undefined && <i>/{entry.max}</i>}
            <small>{entry.label}</small>
            {entry.note != null && <small>{entry.note}</small>}
          </span>
        ))}
      </span>
    ) : (
      count != null && <span className={cn('su-rule-head__note', CAPS)}>{count as ReactNode}</span>
    )
    return (
      <div className={cn('su-rule-head', className)} data-slab="" data-look="rule">
        <Label
          id={id}
          ref={ref}
          tabIndex={tabIndex}
          className={cn('su-rule-head__label', CAPS, tabIndex !== undefined && FOCUS_RING)}
        >
          {label}
        </Label>
        {tally}
        {actions && <div className="su-slab__actions su-rule-head__actions">{actions}</div>}
      </div>
    )
  }
  // The summary (C10): at most two counts, drawn by `Chips` as measures; a
  // count's note ("as printed") follows the strip as muted text.
  const chips = counts && slabSummary(counts)
  const titles = chips?.flatMap(chip => (chip.title ? [chip.title] : [])) ?? []
  const countNode = chips ? (
    <span style={COUNT_STAT} title={titles.length ? titles.join('; ') : undefined}>
      <Chips as="span" size="mini" chips={{ ...NO_CHIPS, facts: summaryFacts(chips) }} />
      {chips.map(chip =>
        chip.note != null ? (
          <span key={chip.label} style={COUNT}>
            {chip.note}
          </span>
        ) : null
      )}
    </span>
  ) : (
    count != null && <span style={HINT}>{count as ReactNode}</span>
  )
  return (
    <div className={className} style={ROW} data-slab="">
      <Label
        id={id}
        ref={ref}
        tabIndex={tabIndex}
        className={cn(POSTER_STAMP, tabIndex !== undefined && FOCUS_RING)}
        style={LABEL}
      >
        {label}
      </Label>
      <span aria-hidden="true" style={RULE} />
      {countNode}
      {/* A div, not a span: actions carry block-level content (the Ko-fi widget
          renders a div), and a div inside a span is invalid HTML. Both are flex
          items of the same row, so nothing moves. */}
      {actions && (
        <div className="su-slab__actions" style={ACTIONS}>
          {actions}
        </div>
      )}
    </div>
  )
}
