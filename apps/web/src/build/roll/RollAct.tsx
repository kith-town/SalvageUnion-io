/** A shortcut into a sheet's Roll, on the row of the thing it rolls. */

import { Button } from '../../components/index'
import { buildRollCopy } from '../../messages/build-roll'

export function RollAct({
  name,
  attack = false,
  onRoll
}: {
  name: string
  attack?: boolean
  onRoll: () => void
}) {
  return (
    <Button
      size="compact"
      className="su-steps-act"
      data-print="hide"
      aria-haspopup="dialog"
      aria-label={buildRollCopy(attack ? 'attackWith' : 'useNamed', { name })}
      onClick={event => {
        // The press rolls; it never opens the row.
        event.stopPropagation()
        onRoll()
      }}
    >
      {buildRollCopy(attack ? 'attack' : 'use')}
    </Button>
  )
}
