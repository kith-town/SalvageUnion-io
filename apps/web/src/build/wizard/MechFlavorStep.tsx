import { buildWizardCopy } from '../../messages/build-wizard'
import { RollTableButton } from './RollTableButton'
import type { MechRollField, RollTableDeps } from './rollTableHelpers.model'
import { MECH_ROLL_TABLE_NAMES } from './rollTableHelpers.model'
import { WizTextField } from './WizTextField'
import { stepColumnStyle } from './wizardStyles.model'

type MechFlavorStepProps = {
  /** Which flavor fact this step edits (also picks the d20 roll table). */
  field: MechRollField
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  /** Appearance is a multiline field; the rest a single line. */
  multiline?: boolean
  /** The field its step waits for (the Mech's name); the rest may be left empty. */
  required?: boolean
  /** Enter in the field: the step's own act (r8 E8). */
  onEnter?: (() => void) | undefined
  /** Injectable roll deps for testing. */
  _deps?: RollTableDeps
}

/**
 * Featherweight mech flavor step (Mech Workshop steps 6–8: Quirk, Appearance,
 * Pattern Name): a live text field (`WizTextField`, saved as typed) plus a
 * d20 roll-table assist. The roll result writes into the field and stays
 * editable — roll is an assist, never a commitment.
 */
export function MechFlavorStep({
  field,
  label,
  value,
  onChange,
  placeholder,
  multiline = false,
  required = false,
  onEnter,
  _deps
}: MechFlavorStepProps) {
  return (
    <div className="su-wiz-stack su-wiz-stack--12" style={stepColumnStyle}>
      <WizTextField
        label={label}
        value={value}
        onChange={onChange}
        multiline={multiline}
        required={required}
        optional={!required}
        placeholder={placeholder}
        onEnter={onEnter}
        labelAction={
          <RollTableButton
            table={MECH_ROLL_TABLE_NAMES[field]}
            replaces={value}
            onRoll={onChange}
            ariaLabel={buildWizardCopy('roll', { lowerCase: label.toLowerCase() })}
            _deps={_deps}
          />
        }
      />
    </div>
  )
}
