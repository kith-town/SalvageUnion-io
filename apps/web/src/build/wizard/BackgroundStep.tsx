import { buildWizardCopy } from '../../messages/build-wizard'
import { RollTableButton } from './RollTableButton'
import type { RollTableDeps } from './rollTableHelpers.model'
import { WizTextField } from './WizTextField'
import { stepColumnStyle, textSmStyle } from './wizardStyles.model'

type BackgroundStepProps = {
  background: string
  onChange: (value: string) => void
  /** Freeform bio / backstory (distinct from the short Background archetype). */
  description: string
  onDescriptionChange: (value: string) => void
  /** Injectable deps for testing. */
  _rollDeps?: RollTableDeps
}

/**
 * Background step — roll-table driven or freeform (slot exists in the design
 * stepper; the UI itself is undesigned, so it follows the Identity form
 * vocabulary).
 */
export function BackgroundStep({
  background,
  onChange,
  description,
  onDescriptionChange,
  _rollDeps
}: BackgroundStepProps) {
  return (
    <div className="su-wiz-stack su-wiz-stack--20" style={stepColumnStyle}>
      <p style={textSmStyle}>{buildWizardCopy('describeYourPilotsBackgroundRoll')}</p>
      <WizTextField
        label={buildWizardCopy('background')}
        optional
        multiline
        value={background}
        onChange={onChange}
        placeholder={buildWizardCopy('whereDidYouComeFrom')}
        labelAction={
          <RollTableButton
            field="background"
            replaces={background}
            onRoll={onChange}
            ariaLabel={buildWizardCopy('roll', { lowerCase: 'background' })}
            _deps={_rollDeps}
          />
        }
      />
      <WizTextField
        label={buildWizardCopy('bio')}
        optional
        multiline
        value={description}
        onChange={onDescriptionChange}
        placeholder={buildWizardCopy('theirStorySoFarHistory')}
      />
    </div>
  )
}
