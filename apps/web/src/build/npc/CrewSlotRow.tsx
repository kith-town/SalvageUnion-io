import { Badge, Button, Entity } from '../../components/index'
import { curlyQuotes } from '../../lib/curlyQuotes'
import type { CrewAssignment, CrewSlotView } from '../../lib/npcs/npcModel'
import type { UnitReading } from '../../lib/units/unitModel'
import { unitRowModel } from '../../lib/units/unitModel'
import { useSplitBeside } from '../../lib/useSplitBeside'
import { npcCopy } from '../../messages/build-npc'
import { HINT } from './npcStyles.model'

/**
 * One slot on the board, a Compact in select mode (EDL "Modes"): picking it opens
 * the slot. Filled, it is the NPC (dashed, HOMEBREW); designing, the slot's
 * position under an "Editing" seal; else the book's crew line. The slot's
 * name is its note, the HP a chip (`HP | 4`), Design the Compact's control.
 */
export function CrewSlotRow({
  slot,
  assignment,
  current,
  allowed,
  onOpen
}: {
  slot: CrewSlotView
  assignment: CrewAssignment | undefined
  current: boolean
  allowed: boolean
  onOpen: () => void
}) {
  // Beside its panel the row is the press, and names its slot, who fills it in a line under it:
  // a side half's width would cut the name short.
  const beside = useSplitBeside()
  const npc = assignment?.npc ?? null
  const designing = !assignment && current && allowed
  const name = assignment
    ? (npc?.name ?? npcCopy('assignedNpcUnavailable'))
    : designing
      ? slot.position
      : (slot.bookName ?? slot.position)
  const readings: UnitReading[] = assignment
    ? npc
      ? [
          { label: npcCopy('role'), value: npc.position ?? slot.position },
          { label: npcCopy('hp'), value: npc.hitPoints }
        ]
      : []
    : [
        ...(designing || !slot.bookName ? [] : [{ label: npcCopy('role'), value: slot.position }]),
        { label: npcCopy('hp'), value: slot.hitPoints }
      ]
  return (
    <li>
      <Entity
        size="compact"
        model={unitRowModel({
          kind: 'npc',
          name: beside ? slot.name : name,
          note: beside ? undefined : slot.label,
          userMade: !!assignment && npc !== null,
          readings: beside ? [] : readings
        })}
        mode={{
          kind: 'select',
          role: 'radio',
          selected: current,
          onSelect: onOpen,
          ...(designing ? { seal: 'Editing' } : {}),
          label:
            assignment && npc
              ? `${slot.label}: ${curlyQuotes(npc.name)}`
              : `${slot.label}: ${slot.position}`
        }}
        labels={
          assignment || beside ? undefined : (
            <Badge shape="stamp" size="mini">
              {designing ? npcCopy('designingNow') : npcCopy('booksCrewLine')}
            </Badge>
          )
        }
        controls={
          !beside && !assignment && !current && allowed ? (
            <Button
              size="compact"
              variant="default"
              onClick={onOpen}
              aria-label={npcCopy('designCrew', { name: slot.name })}
            >
              {npcCopy('design')}
            </Button>
          ) : undefined
        }
      />
      {beside && name !== slot.name && <p style={HINT}>{name}</p>}
    </li>
  )
}
