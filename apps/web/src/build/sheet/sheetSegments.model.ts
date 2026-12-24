/**
 * The Pilot | Mech | Crawler switch's segments: wired pilot and mech sheets only;
 * each present counterpart gets one, the viewed kind active. A counterpart with
 * nowhere to go (`hrefFor` → undefined) gets none. A crawler has no switch: it homes
 * a whole crew, many pilots and mechs, so one Pilot and one Mech segment (and the
 * sticky bar's linked Minis, which read the same set) misname it; its Related units
 * list them all.
 */

import type { SheetKind } from 'game-domain/entityKinds'
import type { EntityRef } from 'game-domain/schemas/entity'
import { unitDisplayName } from '../../lib/entities/unitDisplayName'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { SheetComposition } from './composition.model'
import type { LiveSheetSegment } from './LiveSheet'

export function sheetSegments(
  kind: SheetKind,
  composition: SheetComposition,
  wired: boolean,
  hrefFor: (kind: EntityRef['type'], id: string) => string | undefined
): LiveSheetSegment[] | undefined {
  if (!wired || kind === 'crawler') return undefined
  const segments: LiveSheetSegment[] = []
  const counterparts = [
    { key: 'pilot', label: buildSheetCopy('pilot'), unit: composition.pilot },
    { key: 'mech', label: buildSheetCopy('mech'), unit: composition.mech },
    { key: 'crawler', label: buildSheetCopy('crawler'), unit: composition.crawler }
  ] as const
  for (const { key, label, unit } of counterparts) {
    const href = unit ? hrefFor(key, unit.id) : undefined
    if (unit && href !== undefined) {
      const name = unitDisplayName(unit)
      segments.push({ key, label, name, id: unit.id, href, active: kind === key })
    }
  }
  return segments
}
