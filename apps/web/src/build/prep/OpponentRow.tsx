import type { EncounterOpponent } from 'game-domain/schemas/encounter'
import type { CSSProperties, ReactNode } from 'react'
import { useId, useState } from 'react'
import { UnitDown } from '../../components/entity/UnitDown'
import { ReferenceEntityCard, tokens } from '../../components/index'
import { UnitRow } from '../../components/shared/UnitRow'
import { VITAL, vitalReading } from '../../lib/units/readings'
import { SheetVitalGauge } from '../sheet/SheetVitalGauge'
import { hpOf, opponentAsTray, opponentNote } from './encounter.model'

/** The open card sits under its row, one list gap below it. */
const OPEN_CARD = { marginTop: tokens.space[8] } satisfies CSSProperties

/** Its count, under its name. */
const COUNT = { padding: tokens.space[8] } satisfies CSSProperties

/**
 * One opponent in the list: its name opens its card under it (MD3-10), the
 * book's or the Mediator's own design, so what it does is read where it is
 * prepped; a second press shuts it. The one place a Compact expands in place
 * (ruleset §1.5, C8): the card is read-only, and the name says whether it is
 * open (`aria-expanded`). Its chip says what it is, so no kind follows its name.
 *
 * Its HP or SP is counted on the row, in Read as in Edit (R11), and at 0 it
 * says Down, as every unit does.
 */
export function OpponentRow({
  opponent,
  menu,
  onHp
}: {
  opponent: EncounterOpponent
  menu: ReactNode
  /** Sets what it has left; absent, the count is only read. */
  onHp: ((hp: number) => void) | undefined
}) {
  const { entity, pattern } = opponentAsTray(opponent)
  const [open, setOpen] = useState(false)
  const cardId = useId()
  const hp = hpOf(opponent)
  const vital = opponent.statKind === 'sp' ? VITAL.sp : VITAL.hp
  const readings = [vitalReading(vital, hp, opponent.maxHp)]
  const counted = onHp !== undefined && opponent.maxHp > 0
  return (
    <>
      <UnitRow
        kind="npc"
        name={opponent.name}
        note={opponentNote(opponent)}
        unkinded
        {...(counted
          ? {
              // The gauge has the figures; the row keeps only the word for none left.
              labels: hp === 0 ? <UnitDown readings={readings} /> : undefined
            }
          : { readings })}
        trailing={menu}
        {...(entity !== null
          ? {
              mode: {
                kind: 'link',
                onOpen: () => setOpen(was => !was),
                attrs: { 'aria-expanded': open, 'aria-controls': cardId }
              }
            }
          : {})}
      />
      {counted && (
        // biome-ignore lint/a11y/useSemanticElements: a labeled group names whose HP it is; a <fieldset> would draw a form's box
        <div role="group" aria-label={opponent.name} style={COUNT}>
          <SheetVitalGauge
            vital={opponent.statKind}
            size="compact"
            steppers
            value={hp}
            max={opponent.maxHp}
            onChange={onHp}
          />
        </div>
      )}
      {entity !== null && open && (
        <div id={cardId} data-prep-card style={OPEN_CARD}>
          <ReferenceEntityCard data={entity} pattern={pattern ?? undefined} disabled={false} />
        </div>
      )}
    </>
  )
}
