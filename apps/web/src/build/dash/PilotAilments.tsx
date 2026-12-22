/** What ails a pilot: its Conditions, then its Injuries, each beside its label. */

import type { Pilot } from 'game-domain/schemas/pilot'
import type { ReactNode } from 'react'
import { Conditions } from '../../components/app'
import { capsLabel } from '../../components/index'
import { cn } from '../../lib/cn'
import { buildSheetCopy } from '../../messages/build-sheet'
import { ChipListEditor } from '../sheet/ChipListEditor'
import { CONDITION_DRAFT } from '../sheet/chipWell.model'
import { InjuryEditor } from '../sheet/InjuryEditor'
import type { PilotSheetActions } from '../sheet/pilotSheetActions.model'
import { DashGroup } from './Dash'

/** A caps label: the condensed face in capitals (ruleset §3.12). */
const LABEL = cn('su-strip__foot-label', capsLabel({ weight: 'inherit', tracking: 'inherit' }))

/** A label and what it names, wrapping together, so a label never ends a line alone. */
function Ailment({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="su-strip__foot-group">
      <span className={LABEL}>{label}</span>
      {children}
    </div>
  )
}

/** Both lists as Read says them; an empty one is left out. */
export function PilotAilments({
  conditions,
  injuries
}: {
  conditions: readonly string[]
  injuries: readonly string[]
}) {
  return (
    <>
      {conditions.length > 0 && (
        <Ailment label={buildSheetCopy('conditions')}>
          <Conditions conditions={[...conditions]} />
        </Ailment>
      )}
      {injuries.length > 0 && (
        <Ailment label={buildSheetCopy('injuries')}>
          <Conditions conditions={[...injuries]} />
        </Ailment>
      )}
    </>
  )
}

/** Edit writes both here; the strip shows them, in Read and Edit alike. */
export function AilmentsEditor({ pilot, actions }: { pilot: Pilot; actions: PilotSheetActions }) {
  return (
    <>
      <DashGroup title={buildSheetCopy('conditions')}>
        <ChipListEditor
          items={pilot.conditions}
          onChange={actions.handleConditionsChange}
          noun="condition"
          draftWidth={CONDITION_DRAFT}
          unique
        />
      </DashGroup>
      <DashGroup title={buildSheetCopy('injuries')}>
        <InjuryEditor pilot={pilot} onAdd={actions.addInjury} onRemove={actions.removeInjury} />
      </DashGroup>
    </>
  )
}
