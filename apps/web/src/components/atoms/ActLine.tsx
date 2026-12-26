/**
 * ActLine — one thing a unit can do, as a line of a list (`PhoneActions`): its
 * name over a quiet line of what it is, what it costs, and one button that does it. The name
 * is a button too where there are rules to open in place, under the line.
 */

import type { ReactNode } from 'react'
import { useId, useState } from 'react'
import { Button } from './Button'

export function ActLine({
  name,
  note,
  cost,
  act,
  actLabel,
  opensDialog = false,
  onPress,
  rules
}: {
  name: string
  note: ReactNode
  /** What it costs, beside the button. */
  cost?: ReactNode
  act: string
  actLabel: string
  opensDialog?: boolean
  onPress: () => void
  rules?: () => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const words = (
    <>
      <span className="su-act__name">{name}</span>
      {note && <span className="su-act__note">{note}</span>}
    </>
  )
  return (
    <li className="su-act" data-open={open ? '' : undefined}>
      {rules ? (
        <button
          type="button"
          className="su-act__words su-focus-ring"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => setOpen(!open)}
        >
          {words}
        </button>
      ) : (
        <div className="su-act__words">{words}</div>
      )}
      {cost}
      <Button
        size="full"
        className="su-act__go"
        aria-label={actLabel}
        aria-haspopup={opensDialog ? 'dialog' : undefined}
        onClick={onPress}
      >
        {act}
      </Button>
      {open && rules && (
        <div id={id} className="su-act__rules">
          {rules()}
        </div>
      )}
    </li>
  )
}
