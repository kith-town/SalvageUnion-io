import type { CSSProperties } from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button, toast, useOverlayRoot } from '../../components/index'
import { buildWizardCopy } from '../../messages/build-wizard'
import type { PilotRollField, RollTableDeps } from './rollTableHelpers.model'
import { rollForPilotField, rollOnNamedTable } from './rollTableHelpers.model'

const rollButtonStyle = { alignSelf: 'center', flexShrink: 0 } satisfies CSSProperties

type RollTableButtonProps = (
  | {
      /** A pilot identity field, rolled on its table. */
      field: PilotRollField
      table?: never
    }
  | {
      /**
       * Any roll table by name — the table a choice's data points at (P7 D1).
       * The Roll appears only where the data has one.
       */
      table: string
      field?: never
    }
) & {
  onRoll: (value: string) => void
  /** Undo puts the player's words back through this, where a roll says more than its value. */
  onRestore?: (value: string) => void
  /** What the field holds: a roll over the player's own words offers them back. */
  replaces: string
  label?: string
  /** The button's accessible name, when the visible label is not enough. */
  ariaLabel?: string
  /** Injectable deps for testing — omit in production to use defaults. */
  _deps?: RollTableDeps
}

/**
 * Fires the appropriate roll table and passes the result string to onRoll
 * ('⚄ Roll'). Silently no-ops when the table is unavailable
 * (pre-load race). A roll over words the player wrote says so, with an Undo;
 * over an earlier roll it says nothing. In a modal dialog the page's toasts are
 * out of reach, so the Undo stands beside the Roll instead.
 */
export function RollTableButton({
  field,
  table,
  onRoll,
  onRestore = onRoll,
  replaces,
  label = 'Roll',
  ariaLabel,
  _deps
}: RollTableButtonProps) {
  /** The last roll this button wrote, so rolling again over it is no loss. */
  const rolled = useRef<string | null>(null)
  /** This button's own Undo: another field's is not its to take away. */
  const undoId = `wizard-roll-undo${useId()}`
  /** What the field holds as the die lands, which can be after more typing. */
  const held = useRef(replaces)
  const inDialog = useOverlayRoot() !== undefined
  /** In a dialog, the player's words the last roll replaced. */
  const [lost, setLost] = useState<string | null>(null)
  // Words typed since the roll are not its Undo's to take away.
  useEffect(() => {
    held.current = replaces
    if (rolled.current === null || replaces === rolled.current) return
    toast.dismiss(undoId)
    setLost(null)
  }, [replaces, undoId])
  useEffect(() => () => toast.dismiss(undoId), [undoId])

  function handleClick() {
    const result =
      table !== undefined ? rollOnNamedTable(table, _deps) : rollForPilotField(field, _deps)
    void result.then(value => {
      if (value === null) return
      const was = held.current
      const own = was.trim() !== '' && was !== rolled.current
      rolled.current = value
      onRoll(value)
      if (!own) return
      if (inDialog) {
        setLost(was)
        return
      }
      toast.info(buildWizardCopy('replacedYourText'), {
        id: undoId,
        besideActions: true,
        action: { label: buildWizardCopy('undo'), onClick: () => onRestore(was) }
      })
    })
  }

  return (
    <>
      <Button
        size="compact"
        glyph="⚄"
        onClick={handleClick}
        style={rollButtonStyle}
        aria-label={ariaLabel}
      >
        {label}
      </Button>
      {lost !== null && (
        <Button size="compact" onClick={() => onRestore(lost)} style={rollButtonStyle}>
          {buildWizardCopy('undo')}
        </Button>
      )}
    </>
  )
}
