import type { RefAbility, RefClass, RefEquipment } from 'salvageunion-reference'
import { nameToSlug, SalvageUnionReference } from 'salvageunion-reference'
import { FieldError } from '../../components/app'
import { ReferenceEntityCard } from '../../components/index'
import { pilotInventoryUsed } from '../../lib/rules/pilotInventory'
import type { PilotWizardFormState } from '../../lib/wizard/pilotFormState'
import { storedPilotNames } from '../../lib/wizard/pilotFormState'
import { pilotCopy } from '../../messages/build-pilot'
import { abilityColumns, equipmentColumns } from '../wizard/pickColumns'
import { ReviewLedger } from '../wizard/ReviewLedger'
import { ReviewGroup } from '../wizard/ReviewRecap'
import { WizFigures } from '../wizard/WizBuild'
import { PilotStats } from './PilotStats'

/**
 * Typed lookup surfaces for the injectable SUR seam — declared against the
 * real reference entity types so results feed entity cards without casts.
 */
type SURFindAll<T> = { findAll: (fn: (x: T) => boolean) => T[] }
type SURFind<T> = { find: (fn: (x: T) => boolean) => T | undefined }

type ReviewStepProps = {
  form: PilotWizardFormState
  submitError: string | null
  /** Back to the step a group was filled in on. */
  onEdit: (step: 'classAbility' | 'equipment' | 'identity') => void
  /** Injectable SUR for testing. */
  _sur?: {
    Classes: SURFind<RefClass>
    Abilities: SURFindAll<RefAbility>
    Equipment: SURFindAll<RefEquipment>
  }
}

const ABILITY_COLUMNS = abilityColumns<RefAbility>()

/**
 * Step 4 · Review. The pilot as the sheet will read: who they are in rows,
 * their starting numbers, their ability and their equipment a Ledger each
 * (the pickers' own columns, each made choice a chip under its line, hard
 * rule R60), and their class beside it as its contentful card.
 */
export function ReviewStep({ form, submitError, onEdit, _sur }: ReviewStepProps) {
  const choices = form.equipmentChoices
  const stored = storedPilotNames(form)
  const surClasses = _sur?.Classes ?? SalvageUnionReference.Classes
  const surAbilities = _sur?.Abilities ?? SalvageUnionReference.Abilities
  const surEquipment = _sur?.Equipment ?? SalvageUnionReference.Equipment

  const selectedClass = form.classId ? surClasses.find(c => c.id === form.classId) : undefined
  const chosenAbilities = form.abilities
    .map(slug => surAbilities.findAll(a => nameToSlug(a.name) === slug)[0])
    .filter(a => a !== undefined)
  const chosenEquipment = form.equipment
    .map(slug => surEquipment.findAll(e => nameToSlug(e.name) === slug)[0])
    .filter(e => e !== undefined)
  const equipmentCols = equipmentColumns<RefEquipment>(item => choices?.[nameToSlug(item.name)])

  return (
    <div className="su-wiz-compare-layout su-wiz-compare-layout--wide">
      <div className="su-wiz-compare-main">
        <ReviewGroup
          title={pilotCopy('whoTheyAre')}
          onEdit={() => onEdit('identity')}
          rows={[
            // As stored: the optional name, left blank, is the required one (r7 F7).

            { label: pilotCopy('callsign'), value: stored.callsign, required: true },
            { label: pilotCopy('name'), value: stored.name, required: true },
            // Chosen, it is the card beside these.

            ...(selectedClass ? [] : [{ label: pilotCopy('class'), value: null, required: true }]),
            { label: pilotCopy('motto'), value: form.motto },
            { label: pilotCopy('keepsake'), value: form.keepsake },
            { label: pilotCopy('appearance'), value: form.appearance },
            { label: pilotCopy('background'), value: form.background }
          ]}
        />
        {submitError && <FieldError>{submitError}</FieldError>}
        {/* On screen the side half has them. */}
        <div className="su-wiz-printed">
          <WizFigures>
            <PilotStats inventoryUsed={pilotInventoryUsed({ ...form, genericInventory: [] })} />
          </WizFigures>
        </div>
        <div className="su-wiz-ledgers">
          <ReviewLedger
            title={pilotCopy('abilities')}
            entities={chosenAbilities}
            columns={ABILITY_COLUMNS}
            empty={pilotCopy('noAbilityChosen')}
            onEdit={() => onEdit('classAbility')}
          />
          <ReviewLedger
            title={pilotCopy('equipment')}
            entities={chosenEquipment}
            columns={equipmentCols}
            choices={choices}
            empty={pilotCopy('noEquipmentChosen')}
            onEdit={() => onEdit('equipment')}
          />
        </div>
      </div>
      <div className="su-wiz-compare-detail">
        {selectedClass && (
          <ReferenceEntityCard
            data={selectedClass}
            size="compact"
            hide={{ actions: true, choices: true }}
          />
        )}
      </div>
    </div>
  )
}
