import { CONDITION_LABELS } from 'salvageunion-reference'
import type { BadgeTone } from './Badge'
import { Badge } from './Badge'
import type { EntityStatus } from './entityStatus'

/** The domain vocabulary maps onto the shared badge tones — one rendering. */
const STATUS_TONES: Record<EntityStatus, BadgeTone> = {
  intact: 'ok',
  damaged: 'warn',
  destroyed: 'bad'
}

/**
 * CONDITION — the one rendering of an entity's condition where it only reads
 * (ruleset §2.3, §5.9: an atom, Badge(tone) in the condition vocabulary): in a
 * strip it is the chip group's state slot (`chips-and-actions.md` C8), a card's,
 * a Compact's or a sheet item's alike. Where it can be set it is a
 * `ConditionMenu`.
 */
export function StatusBadge({ status }: { status: EntityStatus }) {
  const label = CONDITION_LABELS[status]
  // R58: Intact, the default, is quiet; a state that is news is toned.
  return status === 'intact' ? (
    <Badge surface="quiet">{label}</Badge>
  ) : (
    <Badge surface="tone" tone={STATUS_TONES[status]}>
      {label}
    </Badge>
  )
}
