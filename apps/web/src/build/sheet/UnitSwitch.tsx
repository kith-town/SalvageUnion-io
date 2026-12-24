import { Button } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { LiveSheetSegment } from './LiveSheet'
import type { SheetEmbed } from './sheetEmbed.model'
import { swapHere } from './sheetEmbed.model'

/**
 * Pilot | Mech, at the header's far end at every width. The active segment is the
 * sheet being viewed (an ink plate, never rust: a here-state is ink; no link, as
 * there is nowhere to go); the other is its wired counterpart's sheet.
 */
export function UnitSwitch({
  pair,
  embed
}: {
  pair: readonly LiveSheetSegment[]
  /** The screen it stands inside (Play's pane), which swaps the sheet there. */
  embed: SheetEmbed | null
}) {
  return (
    <nav
      aria-label={buildSheetCopy('assignedSheets')}
      className="su-sheet-live-segments"
      data-print="hide"
    >
      {pair.map(segment => (
        <Button
          key={segment.key}
          {...(segment.active
            ? { 'aria-current': 'page' as const, variant: 'ink' as const }
            : (swapHere(embed, segment.key, segment.id) ?? { href: segment.href }))}
          size="compact"
          className="su-page-action"
        >
          {segment.label}
        </Button>
      ))}
    </nav>
  )
}
