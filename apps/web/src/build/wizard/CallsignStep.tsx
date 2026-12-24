import { REQUIRED_PILOT_NAME } from '../../lib/wizard/pilotFormState'
import { buildWizardCopy } from '../../messages/build-wizard'
import { RollTableButton } from './RollTableButton'
import type { RollTableDeps } from './rollTableHelpers.model'
import { PILOT_IDENTITY_ROLLS } from './rollTableHelpers.model'
import { WizTextField } from './WizTextField'
import { stepColumnStyle } from './wizardStyles.model'

type CallsignStepProps = {
  name: string
  callsign: string
  onChange: (field: 'name' | 'callsign', value: string) => void
  /** Injectable deps for testing. */
  _rollDeps?: RollTableDeps
}

/**
 * Step 4 · Choose your Callsign (Pilot Bay p.19), with the Name beside it.
 * Which of the two is required is the owner's ruling (`REQUIRED_PILOT_NAME`,
 * r7 F7): the Callsign, the name the game uses; the Name is optional and,
 * left blank, is stored as the Callsign, which its placeholder shows. Each has
 * a Roll on the p.88 Callsign Table (an assist: the result stays editable).
 */
export function CallsignStep({ name, callsign, onChange, _rollDeps }: CallsignStepProps) {
  const callsignRequired = REQUIRED_PILOT_NAME === 'callsign'
  const field = (which: 'callsign' | 'name', placeholder: string) => {
    const required = (which === 'callsign') === callsignRequired
    const value = which === 'callsign' ? callsign : name
    return (
      <WizTextField
        key={which}
        label={which === 'callsign' ? buildWizardCopy('callsign') : buildWizardCopy('name')}
        value={value}
        onChange={next => onChange(which, next)}
        placeholder={placeholder}
        required={required}
        optional={!required}
        labelAction={
          <RollTableButton
            field={PILOT_IDENTITY_ROLLS[which]}
            replaces={value}
            onRoll={next => onChange(which, next)}
            ariaLabel={buildWizardCopy('roll', { lowerCase: which })}
            _deps={_rollDeps}
          />
        }
      />
    )
  }
  const callsignField = field(
    'callsign',
    (callsignRequired ? '' : name.trim()) || buildWizardCopy('yourPilotCallsign')
  )
  // Left blank, the Name is the Callsign: the placeholder shows it.
  const nameField = field(
    'name',
    (callsignRequired ? callsign.trim() : '') || buildWizardCopy('yourPilotsRealName')
  )
  return (
    <div className="su-wiz-stack su-wiz-stack--20" style={stepColumnStyle}>
      {callsignRequired ? [callsignField, nameField] : [nameField, callsignField]}
    </div>
  )
}
