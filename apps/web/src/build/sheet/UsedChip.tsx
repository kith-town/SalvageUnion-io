import type { CSSProperties } from 'react'
import { Badge, Toggle, tokens } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import { usePrinting } from './printing.model'
import { UsedPip } from './UsedPip'

/** A pilot's traits, each called on once a Downtime. */
export type UsedTraitKey = 'background' | 'motto' | 'keepsake'

const USED_CHIP = { gap: tokens.space[6] } satisfies CSSProperties

/**
 * A trait's once-per-Downtime flag: Mark used, a quiet `Toggle` led by the
 * used pip (the pip is the box; no dashed plate around it), while editable (live play, not gated behind the section edit), at
 * the Mini Size beside the field's label; it reads "Use" while free and
 * "Used" once used (r6 E20: a free one is an act, not a state), its pip
 * carries the state too, and its name says the act. Read-only, a static "Used" stamp shows only when set (an
 * unset one would be a control that isn't).
 */
export function UsedChip({
  label,
  used,
  onToggle
}: {
  label: string
  used: boolean
  onToggle?: (next: boolean) => void
}) {
  const printing = usePrinting()
  if (!onToggle) {
    // On paper a free one is a box to mark, on a sheet read as on one's own.
    if (!used && !printing) return null
    return (
      <Badge shape="chip" style={USED_CHIP}>
        <UsedPip used={used} />
        {buildSheetCopy(used ? 'used' : 'use')}
      </Badge>
    )
  }
  return (
    <Toggle
      variant="quiet"
      size="mini"
      // On paper it is the trait's box, empty or filled in.
      data-print="keep"
      pressed={used}
      glyph={<UsedPip used={used} />}
      onClick={() => onToggle(!used)}
      aria-label={
        used ? buildSheetCopy('resetUsed', { label }) : buildSheetCopy('markUsed', { label })
      }
    >
      {used ? buildSheetCopy('used') : buildSheetCopy('use')}
    </Toggle>
  )
}
