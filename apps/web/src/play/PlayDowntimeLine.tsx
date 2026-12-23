/**
 * PlanLineItem — one line of what a Downtime step will apply (play.md §6):
 * its tick where it may be left out, its chips, and what stands in its way.
 */

import { useId } from 'react'
import { Button, Checkbox, capsLabel, cn, SELECT_DIM, Stat } from '../components/index'
import { playCopy } from '../messages/play'
import type { PlanLine } from './playDowntime.model'

/** A line's title is a caps label; its weight is the `strong`'s. */
const LINE_LABEL = cn('su-play-dt-line__label', capsLabel({ weight: 'inherit' }))

export function PlanLineItem({
  line,
  ticked,
  onToggle,
  disabled,
  crawlerHref
}: {
  line: PlanLine
  ticked: boolean
  onToggle: () => void
  disabled: boolean
  /** Solo, where a line that needs a Union Crawler links to making one. */
  crawlerHref: string | null
}) {
  const id = useId()
  return (
    // An unticked line wears select mode's one dim (hard rule R15).
    <li className={cn('su-play-dt-line', line.skippable && !ticked && SELECT_DIM)}>
      {line.skippable ? (
        // The check is named by the title beside it, never a hand-rolled <label> (R16).
        <span className={LINE_LABEL}>
          <Checkbox
            id={id}
            checked={ticked}
            onChange={onToggle}
            disabled={disabled}
            aria-labelledby={`${id}-title`}
            hitArea
          />
          <strong id={`${id}-title`}>{line.title}</strong>
        </span>
      ) : (
        <strong className={LINE_LABEL}>{line.title}</strong>
      )}
      {line.blocked ? (
        <span className="su-play-act__need">{line.blocked}</span>
      ) : (
        <span className="su-play-dt-line__chips">
          {line.chips.map(chip => (
            <Stat key={chip.label} size="mini" label={chip.label} value={chip.value} />
          ))}
        </span>
      )}
      {line.note && <span className="su-play-act__need">{line.note}</span>}
      {line.needsCrawler && crawlerHref !== null && (
        <Button size="mini" href={crawlerHref}>
          {playCopy('makeAUnionCrawler')}
        </Button>
      )}
    </li>
  )
}
