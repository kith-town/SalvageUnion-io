import type { CSSProperties, MouseEvent, ReactNode } from 'react'
import { cn } from '../../../lib/cn'
import { Badge } from '../../atoms/Badge'
import { Checkbox } from '../../atoms/Checkbox'
import { FOCUS_RING } from '../../atoms/interaction'
import { RadioCard } from '../../containers/RadioCardGroup'
import type { EntityMode } from '../types'

/** An unpicked card's seal: its room, undrawn. */
const HELD = { display: 'inline-flex', flex: 'none', visibility: 'hidden' } satisfies CSSProperties

type SelectMode = Extract<EntityMode, { kind: 'select' }>

/**
 * SELECT's seal in the head's right slot: "Selected", ink. With `shown` false it
 * is not drawn but keeps its place, so picking a card moves none of its numbers.
 */
export function SelectedSeal({
  word = 'Selected',
  shown = true
}: {
  word?: string | undefined
  shown?: boolean
}) {
  if (!shown)
    return (
      <span aria-hidden="true" style={HELD}>
        <SelectedSeal word={word} />
      </span>
    )
  return (
    <Badge
      shape="stamp"
      size="mini"
      surface="inverse"
      style={{ flex: 'none', pointerEvents: 'none', whiteSpace: 'nowrap' }}
    >
      {word}
    </Badge>
  )
}

/**
 * SELECT's control in `toggle` mode: a real `<input type="checkbox">` in the
 * head, named for what choosing does. It is the surface's one keyboard and
 * screen-reader path; `accent` paints its check in the head's own foreground
 * so it reads on an ink band and a tone band alike. Its click stops at the box,
 * so the surface's pointer convenience never toggles it a second time.
 */
export function SelectCheck({
  mode,
  label,
  accent
}: {
  mode: SelectMode
  label: string
  accent: string
}) {
  return (
    <Checkbox
      checked={mode.selected}
      onChange={mode.onSelect}
      onClick={(e: MouseEvent) => e.stopPropagation()}
      aria-label={label}
      accent={accent}
    />
  )
}

/**
 * SELECT's surface. `radio` is a `RadioCard` (`role="radio"`, `aria-checked`,
 * the arrow keys inside a `RadioCardGroup`). `toggle` is a plain element whose
 * click is a POINTER convenience only — no role, tab stop or name — because
 * the real control is the `SelectCheck` checkbox inside it: a `role="button"`
 * surface would nest that checkbox in another control and turn the Compact's
 * facts and traits presentational.
 */
export function SelectSurface({
  mode,
  label,
  className,
  style,
  fill = false,
  children
}: {
  mode: SelectMode
  label: string
  className: string
  style?: CSSProperties
  /** The host fills its parent's height (`Box`'s `fill`): `data-fill` on the surface. */
  fill?: boolean
  children: ReactNode
}) {
  if (mode.role === 'radio') {
    return (
      <RadioCard
        selected={mode.selected}
        onSelect={mode.onSelect}
        className={cn(className, FOCUS_RING)}
        style={{ ...style, cursor: 'pointer' }}
        aria-label={label}
        fill={fill}
      >
        {children}
      </RadioCard>
    )
  }
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a pointer convenience; the SelectCheck checkbox inside is the control
    // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard path is the SelectCheck checkbox inside
    <div
      className={className}
      style={{ ...style, cursor: 'pointer' }}
      data-fill={fill || undefined}
      onClick={mode.onSelect}
    >
      {children}
    </div>
  )
}
