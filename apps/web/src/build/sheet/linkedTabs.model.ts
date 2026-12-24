/**
 * The tabs a pilot's sheet has for what is theirs: their mech, their crawler, and
 * each companion (the pilot's own, then the mech's), so one address shows it all.
 * A tab stands only where there is such a unit and the viewer may open it: one a
 * public page only names ("Mech · not shared") has none.
 */

import type { SheetKind } from 'game-domain/entityKinds'
import type { EntityRef } from 'game-domain/schemas/entity'
import type { PartnerInstance } from 'game-domain/schemas/partner'
import type { Pilot } from 'game-domain/schemas/pilot'
import { resolvePartnerStatBlock } from '../../lib/rules/partnerStats'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { SheetComposition } from './composition.model'
import { partnerDisplayName } from './partnerDisplay.model'
import type { LinkedSheetTab } from './sheetTab.model'

export type LinkedTab = { tab: LinkedSheetTab; label: string } & (
  | { shows: 'unit'; kind: SheetKind; id: string }
  | { shows: 'companion'; hostKind: 'pilot' | 'mech'; hostId: string; partnerId: string }
)

type Host = {
  hostKind: 'pilot' | 'mech'
  id: string
  partners?: readonly PartnerInstance[] | undefined
}

export function linkedTabsOf(
  pilot: Pilot,
  { mech, crawler }: Pick<SheetComposition, 'mech' | 'crawler'>,
  hrefFor: (kind: EntityRef['type'], id: string) => string | undefined
): LinkedTab[] {
  const tabs: LinkedTab[] = []
  const flown = mech && hrefFor('mech', mech.id) !== undefined ? mech : null
  if (flown) {
    tabs.push({
      tab: 'mech',
      label: buildSheetCopy('mech'),
      shows: 'unit',
      kind: 'mech',
      id: flown.id
    })
  }
  if (crawler && hrefFor('crawler', crawler.id) !== undefined) {
    tabs.push({
      tab: 'crawler',
      label: buildSheetCopy('crawler'),
      shows: 'unit',
      kind: 'crawler',
      id: crawler.id
    })
  }
  const hosts: Host[] = [
    { hostKind: 'pilot', id: pilot.id, partners: pilot.partners },
    ...(flown ? [{ hostKind: 'mech' as const, id: flown.id, partners: flown.partners }] : [])
  ]
  // Two of one name (a Mech that fields four drones) are told apart by number.
  const named = new Map<string, number>()
  for (const { hostKind, id, partners = [] } of hosts) {
    for (const partner of partners) {
      if (!resolvePartnerStatBlock(partner)) continue
      const name = partnerDisplayName(partner)
      const count = (named.get(name) ?? 0) + 1
      named.set(name, count)
      tabs.push({
        tab: `companion-${partner.id}`,
        label: count > 1 ? `${name} ${count}` : name,
        shows: 'companion',
        hostKind,
        hostId: id,
        partnerId: partner.id
      })
    }
  }
  return tabs
}
