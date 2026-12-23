/**
 * CargoCatTag — a lot's kind on its hold row ("Sealed", "System", "Power"),
 * which says what it means on press or hover (r5 B4): a tag nothing explained
 * read as a state the player had to guess at.
 */

import type { CargoLot } from 'game-domain/schemas/cargoLot'
import { PopoverPanel } from '../../components/app'
import { Button } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'

/** What the tag means, each key said as a literal so the catalogue sees it. */
function meaning(cat: Exclude<CargoLot['cat'], 'SCRAP'>, module: boolean): string {
  if (module) return buildSheetCopy('cargoModuleMeans')
  if (cat === 'SEALED') return buildSheetCopy('cargoSealedMeans')
  if (cat === 'SYSTEM') return buildSheetCopy('cargoSystemMeans')
  return buildSheetCopy('cargoPowerMeans')
}

/** A lot's tag; Scrap carries none (its Tech Level says it), and a stored Module says Module. */
export function CargoCatTag({ lot: { cat, part } }: { lot: Pick<CargoLot, 'cat' | 'part'> }) {
  if (cat === 'SCRAP') return null
  const module = part?.kind === 'module'
  const label = module ? 'MODULE' : cat
  return (
    <PopoverPanel
      trigger={
        <Button variant="ghost" size="mini">
          {label}
        </Button>
      }
      label={label}
      openOnHover
      side="top"
      align="center"
    >
      <span>{meaning(cat, module)}</span>
    </PopoverPanel>
  )
}
